// AI 실행기·작업 큐 (BE-03): 요청 → 진행 상태 → 결과. 입찰마다 한 번에 하나씩 실행하고, 같은 종류의 중복 요청은 기존 작업을 돌려준다.
// 결과는 공유 패키지 형식으로 검증한 뒤에만 반영하고, 실패하면 원본 결과를 .jobs/에 남긴다.
import fs from 'node:fs';
import { resultValidators, countPages, allocatePages, gradeRank, isUnstable } from '@jm/shared';
import type {
  Analysis, AnalysisDiff, AnalysisKind, CapabilityCard, Job, JobKind, MatrixCell, NewProgramsDoc, Outline, Page, Rehearsal, ReviewComment, ReviewRound, Source, WinTheme,
} from '@jm/shared';
import { type BidDB, type Store, clone, now } from './store';
import { HttpError } from './http';
import { log } from './log';
import type { AiAdapter } from './ai/types';
import { buildInput } from './ai/input';
import { evidenceChecks, isExcluded, orderedPages, runRuleChecks, scoreRange, settingsOf, usableCard, verifyTheme, latestRound } from './logic';
import { sanitizeContent, toPlan } from './sanitize';
import { findDefiniteClaims } from '@jm/shared';

export const KIND_LABEL: Record<JobKind, string> = { analyze: 'RFP 분석', fit: '적합도 판정', strategy: '전략 생성', outline: '목차·분량', draft: '초안 생성', rewrite: 'AI 다시 쓰기', review: '검사 실행', rehearsal: '리허설 원고', 'profile-extract': '카드 후보 추출' };
const KINDS = Object.keys(KIND_LABEL) as JobKind[];
export const isJobKind = (k: unknown): k is JobKind => KINDS.includes(k as JobKind);

export function prereq(b: BidDB, kind: JobKind): string | null {
  const rfp = b.sources.some((s) => s.kind === 'RFP' && s.status !== 'failed' && s.status !== 'pending');
  if (kind === 'analyze') return rfp ? null : 'RFP를 먼저 등록하세요';
  if (kind === 'profile-extract') return b.sources.some((s) => s.status === 'done' || s.status === 'partial') ? null : '추출이 끝난 자료를 먼저 등록하세요';
  if (!b.analysis) return '먼저 RFP 분석을 실행하세요';
  if (kind === 'fit') return null;
  if (kind === 'strategy') return b.fit ? null : '먼저 적합도 판정을 실행하세요';
  if (kind === 'outline') return b.themes ? null : '먼저 전략을 생성하세요';
  if (kind === 'draft') return b.outline ? null : '먼저 목차·분량을 설계하세요';
  if (kind === 'rewrite' || kind === 'review') return b.pages.length ? null : '먼저 초안을 생성하세요';
  if (kind === 'rehearsal') return b.rounds.length ? null : '먼저 검사를 실행하세요';
  return null;
}

export interface RunnerOptions { adapter: AiAdapter; timeoutMs?: number }
export class JobRunner {
  adapter: AiAdapter; timeoutMs: number;
  private chains = new Map<string, Promise<void>>(); // 입찰 id → 실행 줄
  private aborts = new Map<string, AbortController>();
  constructor(public s: Store, opt: RunnerOptions) { this.adapter = opt.adapter; this.timeoutMs = opt.timeoutMs ?? Number(process.env.JM_JOB_TIMEOUT_MS ?? 600000); }

  request(b: BidDB, kind: JobKind, params: Record<string, string> = {}): Job {
    const dup = b.jobs.find((j) => j.kind === kind && (j.status === 'queued' || j.status === 'running') && (kind !== 'rewrite' || j.params?.pageId === params.pageId));
    if (dup) return dup;
    const job: Job = { id: this.s.nextId('JOB'), kind, bidId: b.bid.id, status: 'queued', message: '대기 중', startedAt: now(), progress: 0, params };
    b.jobs.push(job); this.s.persist(b);
    this.aborts.set(job.id, new AbortController());
    const prev = this.chains.get(b.bid.id) ?? Promise.resolve();
    this.chains.set(b.bid.id, prev.then(() => this.execute(b, job)).catch(() => undefined));
    return job;
  }
  find(jobId: string): { b: BidDB; job: Job } | null {
    for (const b of this.s.bids.values()) { const job = b.jobs.find((j) => j.id === jobId); if (job) return { b, job }; }
    return null;
  }
  cancel(jobId: string): Job | null {
    const f = this.find(jobId); if (!f) return null;
    if (f.job.status === 'queued' || f.job.status === 'running') { this.aborts.get(jobId)?.abort(); f.job.status = 'canceled'; f.job.message = '취소됨'; f.job.finishedAt = now(); this.s.persist(f.b); }
    return f.job;
  }
  /** 시험용: 이 입찰의 진행 중인 작업이 모두 끝날 때까지 기다린다 */
  async idle(bidId: string) { await this.chains.get(bidId); }

  private async execute(b: BidDB, job: Job) {
    if (job.status === 'canceled') return;
    const stat = () => job.status as string;
    const ctl = this.aborts.get(job.id)!;
    const save = () => this.s.persist(b);
    const fail = (msg: string) => { if (stat() === 'canceled') return; job.status = 'failed'; job.error = msg; job.message = '실패'; job.finishedAt = now(); save(); log.error('job failed', { jobId: job.id, kind: job.kind }); };
    job.status = 'running'; job.message = '시작'; job.progress = 5; save();
    const timer = setTimeout(() => { ctl.abort(); fail(`작업 시간 제한(${Math.round(this.timeoutMs / 1000)}초)을 넘어 중단했습니다`); }, this.timeoutMs);
    try {
      const built = buildInput(this.s, b, job.kind, job.params ?? {});
      // 작업 입력 로그: 파일 이름과 크기만 남긴다(내용 없음). 어떤 자료가 AI에 갔는지 나중에 검사한다 (BE-03·BE-17)
      this.s.writeJson(`bids/${b.dir}/.jobs/${job.id}.inputs.json`, {
        jobId: job.id, kind: job.kind, adapter: this.adapter.name, files: built.files.map((f) => ({ name: f.name, bytes: Buffer.byteLength(f.content) })),
        excluded: built.excluded, instructionLikeSentences: built.instructionLike,
      });
      job.warnings = [];
      if (built.instructionLike) job.warnings.push(`문서 안에 지시문처럼 보이는 문장 ${built.instructionLike}건이 있었습니다. 지시로 실행하지 않고 자료로만 다뤘습니다`);
      const params = { ...(job.params ?? {}), ...this.hiddenParams(b, job.kind) };
      const passes = job.kind === 'review' && job.params?.repeat === '2' ? 2 : 1;
      const results: unknown[] = [];
      for (let pass = 1; pass <= passes; pass++) {
        const r = await this.adapter.run({ jobId: job.id, kind: job.kind, bidDir: b.dir, bidId: b.bid.id, files: built.files, params, pass, signal: ctl.signal, onProgress: (m) => { if (stat() === 'running') { job.message = m; job.progress = Math.min(90, (job.progress ?? 5) + 15); } } });
        results.push(r);
      }
      if (stat() === 'canceled' || stat() === 'failed') return;
      this.s.writeJson(`bids/${b.dir}/.jobs/${job.id}.result.json`, passes === 1 ? results[0] : results); // 원본 결과는 항상 남긴다
      const errs = (resultValidators[job.kind] ?? (() => []))(results[0]);
      if (errs.length) return fail(`AI 결과가 형식에 맞지 않아 반영하지 않았습니다: ${errs.slice(0, 5).join('; ')}`);
      if (passes === 2) { const e2 = resultValidators.review(results[1]); if (e2.length) return fail(`두 번째 채점 결과가 형식에 맞지 않습니다: ${e2[0]}`); }
      job.message = '결과 반영 중'; job.progress = 95;
      const warnings = this.apply(b, job, results[0], passes === 2 ? results[1] : undefined);
      job.warnings = [...(job.warnings ?? []), ...warnings];
      if (!job.warnings.length) delete job.warnings;
      job.status = 'done'; job.message = '완료'; job.progress = 100; job.finishedAt = now(); b.bid.updatedAt = now(); save();
    } catch (e) { if (stat() === 'canceled' || stat() === 'failed') return; fail((e as Error).message); }
    finally { clearTimeout(timer); this.aborts.delete(job.id); }
  }

  /** 어댑터에만 가는 보조 값(이름이 _로 시작). 내장 예시 어댑터가 회차별 결과를 흉내 낼 때 쓴다. */
  private hiddenParams(b: BidDB, kind: JobKind): Record<string, string> {
    if (kind !== 'review') return {};
    const prev = latestRound(b);
    const edited = new Set<string>();
    for (const p of b.pages) if ((b.history[p.id] ?? []).some((h) => h.version > 1 && (!prev || h.savedAt > prev.createdAt)) && p.evalItemId) edited.add(p.evalItemId);
    return { _firstRound: b.rounds.length === 0 ? '1' : '', _prevMockEval: prev ? JSON.stringify(prev.mockEval) : '', _edited: JSON.stringify([...edited]) };
  }

  // ---------- 결과 반영 ----------
  private src(): Source { return this.adapter.resultSource; }
  private apply(b: BidDB, job: Job, result: unknown, second?: unknown): string[] {
    switch (job.kind) {
      case 'analyze': return this.applyAnalyze(b, result as Analysis & { changes?: unknown[] });
      case 'fit': { const f = result as NonNullable<BidDB['fit']>; b.fit = { ...clone(f), source: this.src() }; return []; }
      case 'strategy': return this.applyStrategy(b, result as { matrix: MatrixCell[]; themes: WinTheme[]; programs: NewProgramsDoc });
      case 'outline': return this.applyOutline(b, result as Outline);
      case 'draft': return this.applyDraft(b, result as { pages: Page[]; notes?: Record<string, string> });
      case 'rewrite': return this.applyRewrite(b, job, result as { head?: string; content: string });
      case 'review': return this.applyReview(b, result as ReviewResult, second as ReviewResult | undefined);
      case 'rehearsal': return this.applyRehearsal(b, result as Rehearsal);
      case 'profile-extract': return this.applyProfile(result as { cards: Partial<CapabilityCard>[] });
    }
  }

  private applyAnalyze(b: BidDB, raw: Analysis & { changes?: unknown[] }): string[] {
    const src = this.src(); const fresh = clone(raw); const old = b.analysis; const diffs: AnalysisDiff[] = [];
    const stampAll = <T extends { source?: Source }>(l: T[]) => l.forEach((x) => { x.source = src; });
    stampAll(fresh.hotButtons); stampAll(fresh.requirements); stampAll(fresh.evalItems); stampAll(fresh.kpis); stampAll(fresh.checklists);
    fresh.purpose = { ...fresh.purpose, rfpRef: fresh.purpose.rfpRef ?? null, source: src };
    for (const r of fresh.requirements) { r.pageIds = []; r.rfpRef = r.rfpRef ?? null; }
    const TEXT: Record<AnalysisKind, string> = { purpose: 'text', hotButtons: 'text', checklists: 'text', requirements: 'text', evalItems: 'detail', kpis: 'formula' };
    if (old) {
      for (const kind of ['hotButtons', 'checklists', 'requirements', 'evalItems', 'kpis'] as const) {
        const ol = old[kind] as unknown as Record<string, unknown>[]; const nl = fresh[kind] as unknown as Record<string, unknown>[];
        for (const o of ol) {
          const i = nl.findIndex((n) => n.id === o.id); if (i < 0) continue;
          if (kind === 'checklists') nl[i].state = o.state;
          if (o.source === 'human') { // 사람이 고친 항목은 덮어쓰지 않고 차이만 기록한다
            const tk = TEXT[kind]; if (o[tk] !== nl[i][tk]) diffs.push({ kind, itemId: String(o.id), human: String(o[tk]), ai: String(nl[i][tk]) });
            nl[i] = o;
          }
        }
      }
      if (old.purpose.source === 'human') { if (old.purpose.text !== fresh.purpose.text) diffs.push({ kind: 'purpose', itemId: 'purpose', human: old.purpose.text, ai: fresh.purpose.text }); fresh.purpose = old.purpose; }
    }
    fresh.generatedAt = now(); fresh.diffs = diffs;
    const changes = (raw as { changes?: unknown[] }).changes; delete (fresh as { changes?: unknown }).changes;
    b.analysis = fresh; b.changes = Array.isArray(changes) ? changes : [];
    // 규칙 기준값을 입찰 설정에도 반영(화면의 설정 표시용). 규칙 검사는 analysis.rules를 직접 읽는다
    const w: string[] = [];
    if (!fresh.rules) w.push('RFP에서 규칙 기준값을 읽지 못했습니다. 규칙 검사의 일부 항목이 건너뛰어집니다');
    else b.bid.settings = settingsOf(b);
    if (fresh.hotButtons.length < 3) w.push('핵심 관심사가 3개 미만입니다. 확인하세요');
    const missingRef = [...fresh.requirements, ...fresh.evalItems, ...fresh.kpis].filter((x) => !x.rfpRef).length;
    if (missingRef) w.push(`RFP 근거 위치가 없는 항목 ${missingRef}건(미추출로 표시됩니다)`);
    return w;
  }

  private cleanCards = (b: BidDB, ids: string[]) => ids.filter((id) => { const c = this.s.cards.find((x) => x.id === id); return c && usableCard(b, c); });

  private applyStrategy(b: BidDB, r: { matrix: MatrixCell[]; themes: WinTheme[]; programs: NewProgramsDoc }): string[] {
    const src = this.src(); const w: string[] = [];
    const m = clone(r.matrix).map((c) => ({ ...c, source: src })); const t = clone(r.themes).map((c) => ({ ...c, source: src, selected: !!c.selected })); const p = clone(r.programs);
    p.programs.forEach((x) => { x.source = src; });
    if (b.matrix) for (const c of b.matrix) if (c.source === 'human') { const i = m.findIndex((x) => x.evalItemId === c.evalItemId); if (i >= 0) m[i] = c; }
    if (b.themes) for (const c of b.themes) if (c.source === 'human') { const i = t.findIndex((x) => x.id === c.id); if (i >= 0) t[i] = c; }
    if (b.programs) { for (const c of b.programs.programs) if (c.source === 'human') { const i = p.programs.findIndex((x) => x.id === c.id); if (i >= 0) p.programs[i] = c; } p.ops = b.programs.ops; }
    // 모든 평가항목 행에 판정이 있어야 한다. 빠진 행은 「위험」으로 채워 사람이 보게 한다
    for (const ev of b.analysis?.evalItems ?? []) if (!ev.price && !m.some((c) => c.evalItemId === ev.id)) { m.push({ evalItemId: ev.id, cardIds: [], strength: '없음', verdict: '위험', note: 'AI 결과에 이 평가항목 판정이 없어 위험으로 표시했다', supplement: '추가 자료 요청', source: src }); w.push(`매트릭스에 ${ev.id} 판정이 없어 위험으로 채웠습니다`); }
    m.forEach((c) => { c.cardIds = this.cleanCards(b, c.cardIds); });
    p.limit = settingsOf(b).newProgramBudgetLimit; p.programs.forEach((x) => { x.cardIds = this.cleanCards(b, x.cardIds); });
    let selected = 0;
    for (const x of t) {
      x.cardIds = this.cleanCards(b, x.cardIds);
      // 미확보를 확보한 것처럼 쓴 문장은 계획 문체로 (T03)
      for (const k of ['how', 'evidence', 'benefit'] as const) for (const h of findDefiniteClaims({ content: x[k], cardIds: x.cardIds }, this.s.cards)) x[k] = x[k].replace(h.sentence, toPlan(h.sentence));
      for (const k of ['how', 'evidence', 'benefit'] as const) if (!x[k].trim()) x[k] = '확인 필요'; // 빈 칸은 확인 필요로 명시한다
      x.checks = verifyTheme(x, this.s.cards);
      if (x.checks.some((c) => c.result === 'fail')) x.selected = false;
      if (x.selected) { selected++; if (selected > 3) x.selected = false; }
    }
    b.matrix = m; b.themes = t; b.programs = p; return w;
  }

  private applyOutline(b: BidDB, r: Outline): string[] {
    const o: Outline = { entries: clone(r.entries), source: this.src() };
    const st = settingsOf(b); const w: string[] = [];
    if (!o.entries.some((e) => e.kind === 'crosswalk')) { o.entries.splice(Math.min(2, o.entries.length), 0, { id: 'P-CW', chapter: '평가항목 조견표', title: '평가항목 ↔ 페이지 조견표', kind: 'crosswalk', pages: 1 }); w.push('조견표 페이지가 없어 추가했습니다'); }
    const body = o.entries.filter((e) => e.kind === 'body');
    if (body.length && body.every((e) => !e.pages)) { // 쪽수가 비었으면 공유 패키지로 기본 배분
      const fixedPages = o.entries.filter((e) => e.kind === 'crosswalk').reduce((s, e) => s + e.pages, 0);
      const pts = new Map((b.analysis?.evalItems ?? []).map((e) => [e.id, e.points]));
      const alloc = allocatePages(body.map((e) => ({ id: e.id, points: e.evalItemId ? (pts.get(e.evalItemId) ?? 0) / body.filter((x) => x.evalItemId === e.evalItemId).length : 0, isLever: e.isLever, tasks: e.tasks })), st.bodyPageLimit - fixedPages);
      body.forEach((e) => { e.pages = alloc[e.id] ?? 1; });
    }
    const c = countPages(o, st.bodyPageLimit, st.excludePenalty);
    if (c.over > 0) w.push(`본문 ${c.body}쪽이 상한 ${c.limit}쪽을 ${c.over}쪽 넘습니다 (감점 ${c.overPenalty}점)`);
    b.outline = o; this.ensureBlankPages(b); return w;
  }

  ensureBlankPages(b: BidDB) {
    for (const e of b.outline?.entries ?? []) {
      if (e.kind !== 'body' || b.pages.some((p) => p.id === e.id)) continue;
      b.pages.push({ id: e.id, version: 1, title: e.title, head: '', reqIds: [], evalItemId: e.evalItemId, content: '', cardIds: [], kpiIds: [], themeIds: [], source: this.src(), updatedAt: now(), updatedBy: this.adapter.name });
    }
  }

  private applyDraft(b: BidDB, r: { pages: Page[]; notes?: Record<string, string> }): string[] {
    const w: string[] = []; const src = this.src(); const st = settingsOf(b);
    const ids = new Set((b.outline?.entries ?? []).filter((e) => e.kind === 'body').map((e) => e.id));
    for (const rp of r.pages) {
      if (!ids.has(rp.id)) { w.push(`목차에 없는 페이지 ${rp.id}는 반영하지 않았습니다`); continue; }
      const ex = b.pages.find((p) => p.id === rp.id); const entry = b.outline!.entries.find((e) => e.id === rp.id)!;
      if (ex && ex.source === 'human' && ex.content.trim()) { w.push(`${rp.id}: 사람이 쓴 페이지라 덮어쓰지 않았습니다`); continue; }
      const cardIds = this.cleanCards(b, rp.cardIds);
      const { content, moved } = sanitizeContent(rp.content, cardIds, this.s.cards, st.maskNames);
      const page: Page = { id: rp.id, version: (ex?.version ?? 0) + 1, title: entry.title, head: rp.head, reqIds: rp.reqIds, evalItemId: entry.evalItemId ?? rp.evalItemId, content, cardIds, kpiIds: rp.kpiIds, themeIds: rp.themeIds, source: src, updatedAt: now(), updatedBy: this.adapter.name };
      if (ex) b.pages[b.pages.indexOf(ex)] = page; else b.pages.push(page);
      (b.history[page.id] ??= []).push({ version: page.version, savedAt: now(), savedBy: this.adapter.name, head: page.head, content });
      const memo = [r.notes?.[rp.id], ...moved.map((m) => `본문에서 옮김: ${m}`)].filter(Boolean).join('\n');
      if (memo) b.notes[page.id] = [b.notes[page.id], memo].filter(Boolean).join('\n');
    }
    this.ensureBlankPages(b);
    const c = b.outline ? countPages(b.outline, st.bodyPageLimit, st.excludePenalty) : null;
    if (c && c.over > 0) w.push(`본문 ${c.body}쪽이 상한 ${c.limit}쪽을 ${c.over}쪽 넘습니다`);
    return w;
  }

  private applyRewrite(b: BidDB, job: Job, r: { head?: string; content: string }): string[] {
    const p = b.pages.find((x) => x.id === job.params?.pageId); if (!p) throw new Error(`페이지 ${job.params?.pageId}를 찾을 수 없습니다`);
    const { content, moved } = sanitizeContent(r.content, p.cardIds, this.s.cards, settingsOf(b).maskNames);
    p.version += 1; p.content = content; if (r.head) p.head = r.head; p.updatedAt = now(); p.updatedBy = `${this.adapter.name}(다시 쓰기)`; p.source = this.src();
    (b.history[p.id] ??= []).push({ version: p.version, savedAt: now(), savedBy: 'AI 다시 쓰기', head: p.head, content });
    const memo = [job.params?.instruction && `AI 다시 쓰기 지시: ${job.params.instruction}`, ...moved.map((m) => `본문에서 옮김: ${m}`)].filter(Boolean).join('\n');
    if (memo) b.notes[p.id] = [b.notes[p.id], memo].filter(Boolean).join('\n');
    if (b.decisions.g5.submit || b.decisions.g5.present) if (!b.decisions.recheck.includes('G5')) b.decisions.recheck.push('G5');
    return [];
  }

  private applyReview(b: BidDB, r: ReviewResult, second?: ReviewResult): string[] {
    const prev = latestRound(b); const round = (prev?.round ?? 0) + 1; const w: string[] = [];
    const violations = runRuleChecks(b); // 규칙 검사는 코드가 한다
    const ev = evidenceChecks(this.s, b);
    const mockEval = r.mockEval.map((m) => ({ ...m, scoreRange: m.scoreRange && m.scoreRange !== '-' ? m.scoreRange : scoreRange(b, m.evalItemId, m.grade) }));
    const rd: ReviewRound = {
      round, createdAt: now(), violations, mockEval, competitorStrongest: r.competitorStrongest, competitorWeakest: r.competitorWeakest,
      evidenceChecks: [...ev.map((e) => `${e.pageId}: ${e.text}`), ...r.evidenceChecks], expertChecked: false, expertNote: '', source: this.src(), aiPrediction: true,
    };
    if (second) {
      rd.mockEvalRerun = second.mockEval; const un = isUnstable(mockEval, second.mockEval);
      if (un.length) { rd.unstable = un; w.push(`채점 불안정: ${un.join(', ')} 항목이 두 번 채점에서 두 구간 이상 달랐습니다`); }
    }
    b.rounds.push(rd);
    // 검토 의견 통합: 규칙 위반·근거 검증·AI 의견. 이미 있는 의견(처리 결과 포함)은 건드리지 않는다
    const have = new Set(b.comments.map((c) => c.ruleKey).filter(Boolean));
    const add = (c: Omit<ReviewComment, 'id' | 'status' | 'reason' | 'applied' | 'round'>, key: string) => {
      if (have.has(key)) return; have.add(key);
      b.comments.push({ ...c, id: this.s.nextId('CM'), round, status: '미처리', reason: '', applied: false, ruleKey: key });
    };
    for (const v of violations) if (v.pageId) add({ source: '규칙', pageId: v.pageId, severity: v.severity, problem: v.message, direction: v.expected ? `${v.expected}로 맞춘다` : '고친다' }, `${v.group}:${v.pageId}`);
    for (const e of ev) add({ source: '근거 검증', pageId: e.pageId, severity: '높음', problem: e.text, direction: '계획 문체로 바꾸거나 카드를 확인한다' }, `근거:${e.pageId}:${e.text.slice(0, 30)}`);
    for (const c of r.comments ?? []) add({ source: c.source, pageId: c.pageId, severity: c.severity, problem: c.problem, direction: c.direction }, `ai:${c.pageId}:${c.problem.slice(0, 30)}`);
    return w;
  }

  private applyRehearsal(b: BidDB, r: Rehearsal): string[] {
    const old = b.rehearsal; const base = clone(r);
    const script = base.script.map((s) => { const o = old?.script.find((x) => x.pageId === s.pageId); return o?.edited ? o : { ...s, edited: false }; });
    // 사람이 고친 답변은 남긴다. 경쟁사 비방·단정은 거른다(BE-13)
    const BAN = /비방|형편없|부실|허위로|사기|엉터리/;
    const dropped: string[] = [];
    const qa = base.qa.filter((x) => { if (BAN.test(x.q) || BAN.test(x.a)) { dropped.push(x.id); return false; } return true; }).map((s) => { const o = old?.qa.find((x) => x.id === s.id); return o?.edited ? o : { ...s, edited: false }; });
    const basedOn: Record<string, number> = {};
    for (const s of script) basedOn[s.pageId] = b.pages.find((p) => p.id === s.pageId)?.version ?? 1;
    if (old) b.rehearsalPrev = old; // 이전 원고를 되돌릴 수 있게 남긴다 (T07)
    b.rehearsal = { ...base, script, qa, practice: old?.practice ?? [], limitMinutes: old?.limitMinutes ?? settingsOf(b).presentationMinutes, scriptBasedOn: basedOn, source: this.src() };
    return dropped.length ? [`경쟁사 비방·단정 표현이 있는 예상 질문 ${dropped.length}건을 뺐습니다`] : [];
  }

  private applyProfile(r: { cards: Partial<CapabilityCard>[] }): string[] {
    let added = 0;
    const exists = new Set(this.s.cards.map((c) => c.claim.trim()));
    for (const c of r.cards) {
      const claim = String(c.claim ?? '').trim(); if (!claim || exists.has(claim)) continue;
      const type = c.type as CapabilityCard['type'];
      const prefix = ({ 수행실적: 'PER', 인프라: 'INF', 인력: 'STF', 프로그램: 'PRG', 인증: 'CRT', 네트워크: 'NET', 성과: 'RES', 연구: 'RSC' } as Record<string, string>)[type]; if (!prefix) continue;
      const n = this.s.cards.filter((x) => x.id.startsWith(`CARD-${prefix}-`)).reduce((m, x) => Math.max(m, Number(x.id.split('-')[2])), 0) + 1;
      // AI는 상태를 바꿀 수 없다: 어떤 값이 와도 항상 미확인으로 시작한다 (BE-05)
      this.s.cards.push({
        id: `CARD-${prefix}-${String(n).padStart(3, '0')}`, type, areaId: String(c.areaId ?? ''), claim, entity: c.entity === '관계사' ? '관계사' : 'JM', entityName: c.entityName, asOf: String(c.asOf ?? ''), numbers: c.numbers,
        evidenceLoc: c.evidenceLoc ?? '', status: 'unconfirmed', usage: c.usage ?? '일반 경험', externalAiAllowed: c.externalAiAllowed ?? true, programState: c.programState, source: this.src(), updatedAt: now(), updatedBy: this.adapter.name,
      });
      exists.add(claim); added++;
    }
    this.s.persistProfile();
    return [`카드 후보 ${added}건을 「미확인」으로 등록했습니다`];
  }
}

interface ReviewResult { mockEval: ReviewRound['mockEval']; competitorStrongest: string[]; competitorWeakest: string[]; evidenceChecks: string[]; comments?: Pick<ReviewComment, 'pageId' | 'problem' | 'direction' | 'severity' | 'source'>[] }
void gradeRank; void fs; void isExcluded; void orderedPages; void HttpError;
