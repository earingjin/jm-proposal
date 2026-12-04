// 목업 작업(job) 엔진: 요청 → 진행 상태 조회 → 결과. 시간 경과로 상태를 계산해 새로고침·화면 이동에도 이어진다.
import { buildCrosswalk, findDefiniteClaims, findForbiddenPhrases, findInternalPhrases, findUnmaskedNames, maskName } from '@jm/shared';
import type { AnalysisDiff, AnalysisKind, Job, JobKind, Page, ReviewComment } from '@jm/shared';
import { type BidDB, clone, fx, getDB, nextId, now, save, seedPages } from './db';
import { cardsOf, makeRound, orderedPages, requirementsWithPages, runRuleChecks } from './compute';
import { getScenario } from './scenario';

const DURATION: Record<JobKind, number> = { analyze: 3000, fit: 2000, strategy: 3200, outline: 2200, draft: 3600, rewrite: 1800, review: 3600, rehearsal: 2600, 'profile-extract': 2400 };
const STEPS: Record<JobKind, string[]> = {
  analyze: ['RFP 쪽별 텍스트 읽는 중', '사업 목적·핵심 관심사 추출 중', '요구사항·평가표 정리 중', '득점 레버 계산 중'],
  fit: ['역량 카드 대조 중', '참가자격·사업영역 판정 중', '종합 추천 작성 중'],
  strategy: ['평가항목 × 역량 매트릭스 작성 중', '승부 테마 후보 생성 중', '차별화 검증 4문항 판정 중', '신규사업 초안 작성 중'],
  outline: ['RFP 순서·평가항목 정리 중', '쪽수 배분 계산 중'],
  draft: ['페이지 틀 만드는 중', '헤드 메시지·내용 작성 중', '근거·성과·테마 연결 중'],
  rewrite: ['페이지 읽는 중', '문장 다시 쓰는 중'],
  review: ['규칙 검사 실행 중', '새 세션에서 모의 평가 중', '경쟁사 관점·근거 검증 중', '결과 정리 중'],
  rehearsal: ['페이지별 원고 작성 중', '예상 질의응답 작성 중'],
  'profile-extract': ['문서에서 카드 후보 추출 중'],
};
export const KIND_LABEL: Record<JobKind, string> = { analyze: 'RFP 분석', fit: '적합도 판정', strategy: '전략 생성', outline: '목차·분량', draft: '초안 생성', rewrite: 'AI 다시 쓰기', review: '검사 실행', rehearsal: '리허설 원고', 'profile-extract': '카드 후보 추출' };

export function prereq(b: BidDB, kind: JobKind): string | null {
  const rfp = b.sources.some((s) => s.kind === 'RFP' && s.status !== 'failed' && s.status !== 'pending');
  if (kind === 'analyze') return rfp ? null : 'RFP를 먼저 등록하세요';
  if (!b.analysis) return '먼저 RFP 분석을 실행하세요';
  if (kind === 'fit') return null;
  if (kind === 'strategy') return b.fit ? null : '먼저 적합도 판정을 실행하세요';
  if (kind === 'outline') return b.themes ? null : '먼저 전략을 생성하세요';
  if (kind === 'draft') return b.outline ? null : '먼저 목차·분량을 설계하세요';
  if (kind === 'rewrite') return b.pages.length ? null : '먼저 초안을 생성하세요';
  if (kind === 'review') return b.pages.length ? null : '먼저 초안을 생성하세요';
  if (kind === 'rehearsal') return b.rounds.length ? null : '먼저 검사를 실행하세요';
  return null;
}

export function startJob(b: BidDB, kind: JobKind, params: Record<string, string> = {}): Job {
  const dup = b.jobs.find((j) => j.kind === kind && (j.status === 'queued' || j.status === 'running') && (kind !== 'rewrite' || j.params?.pageId === params.pageId));
  if (dup) return dup;
  const job: Job = { id: nextId('JOB'), kind, bidId: b.bid.id, status: 'queued', message: '대기 중', startedAt: now(), progress: 0, params: { ...params, ...(getScenario().jobFail ? { willFail: '1' } : {}) } };
  b.jobs.push(job); save();
  return job;
}

export function tickJobs() {
  const d = getDB(); let changed = false;
  for (const b of Object.values(d.bids)) {
    for (const j of b.jobs) {
      if (j.status !== 'queued' && j.status !== 'running') continue;
      const el = Date.now() - new Date(j.startedAt).getTime();
      const dur = DURATION[j.kind];
      if (el < 300) { j.status = 'queued'; continue; }
      if (j.params?.willFail && el > dur * 0.6) { j.status = 'failed'; j.error = 'AI 실행기가 응답하지 않습니다(예시 오류). 「다시 실행」을 눌러 보세요'; j.message = '실패'; j.finishedAt = now(); changed = true; continue; }
      if (el >= dur) {
        try { applyJob(b, j); j.status = 'done'; j.message = '완료'; j.progress = 100; }
        catch (e) { j.status = 'failed'; j.error = (e as Error).message; j.message = '실패'; }
        j.finishedAt = now(); changed = true; continue;
      }
      j.status = 'running'; j.progress = Math.round((el / dur) * 100);
      const steps = STEPS[j.kind]; j.message = steps[Math.min(steps.length - 1, Math.floor((el / dur) * steps.length))];
      changed = true;
    }
  }
  if (changed) { save(); window.dispatchEvent(new Event('jm-jobs')); }
}
export function cancelJob(j: Job) { if (j.status === 'queued' || j.status === 'running') { j.status = 'canceled'; j.message = '취소됨'; j.finishedAt = now(); save(); } }

// ---------- 결과 반영 (픽스처) ----------
const TEXT_KEYS: Record<AnalysisKind, string> = { purpose: 'text', hotButtons: 'text', checklists: 'text', requirements: 'text', evalItems: 'detail', kpis: 'formula' };
function applyJob(b: BidDB, job: Job) {
  switch (job.kind) {
    case 'analyze': return applyAnalyze(b);
    case 'fit': b.fit = clone(fx.fit); return;
    case 'strategy': return applyStrategy(b);
    case 'outline': return applyOutline(b);
    case 'draft': seedPages(b, false); ensureBlankPages(b); return;
    case 'rewrite': return applyRewrite(b, job.params?.pageId ?? '', job.params?.instruction ?? '');
    case 'review': return applyReview(b);
    case 'rehearsal': return applyRehearsal(b);
    default: return;
  }
}

function applyAnalyze(b: BidDB) {
  const fresh = clone(fx.analysis);
  const old = b.analysis;
  const diffs: AnalysisDiff[] = [];
  if (old) {
    for (const kind of ['hotButtons', 'checklists', 'requirements', 'evalItems', 'kpis'] as const) {
      const oldList = old[kind] as unknown as Record<string, unknown>[];
      const newList = fresh[kind] as unknown as Record<string, unknown>[];
      oldList.forEach((o) => {
        const i = newList.findIndex((n) => n.id === o.id);
        if (i < 0) return;
        if (kind === 'checklists') newList[i].state = o.state;
        if (o.source === 'human') {
          const tk = TEXT_KEYS[kind];
          if (o[tk] !== newList[i][tk]) diffs.push({ kind, itemId: String(o.id), human: String(o[tk]), ai: String(newList[i][tk]) });
          newList[i] = o;
        }
      });
    }
    if (old.purpose.source === 'human') { if (old.purpose.text !== fresh.purpose.text) diffs.push({ kind: 'purpose', itemId: 'purpose', human: old.purpose.text, ai: fresh.purpose.text }); fresh.purpose = old.purpose; }
  }
  fresh.generatedAt = now(); fresh.diffs = diffs;
  b.analysis = fresh;
}

function applyStrategy(b: BidDB) {
  const m = clone(fx.matrix); const t = clone(fx.themes); const p = clone(fx.programs);
  if (b.matrix) for (const c of b.matrix) if (c.source === 'human') { const i = m.findIndex((x) => x.evalItemId === c.evalItemId); if (i >= 0) m[i] = c; }
  if (b.themes) for (const c of b.themes) if (c.source === 'human') { const i = t.findIndex((x) => x.id === c.id); if (i >= 0) t[i] = c; }
  if (b.programs) { for (const c of b.programs.programs) if (c.source === 'human') { const i = p.programs.findIndex((x) => x.id === c.id); if (i >= 0) p.programs[i] = c; } p.ops = b.programs.ops; }
  const bad = (id: string) => { const c = cardsOf().find((x) => x.id === id); return !c || c.status === 'banned' || b.decisions.excludedCardIds.includes(id); };
  m.forEach((c) => { c.cardIds = c.cardIds.filter((id) => !bad(id)); });
  t.forEach((c) => { c.cardIds = c.cardIds.filter((id) => !bad(id)); });
  b.matrix = m; b.themes = t; b.programs = p;
}

function applyOutline(b: BidDB) {
  b.outline = clone(fx.outline);
  ensureBlankPages(b);
}
export function ensureBlankPages(b: BidDB) {
  if (!b.outline) return;
  for (const e of b.outline.entries) {
    if (e.kind !== 'body') continue;
    if (!b.pages.some((p) => p.id === e.id)) {
      b.pages.push({ id: e.id, version: 1, title: e.title, head: '', reqIds: [], evalItemId: e.evalItemId, content: '', cardIds: [], kpiIds: [], themeIds: [], source: 'sample', updatedAt: now(), updatedBy: '내장 예시' });
      b.history[e.id] = [{ version: 1, savedAt: now(), savedBy: '내장 예시', head: '', content: '' }];
    }
  }
}

/** 다시 쓰기: 이 페이지만 바꾼다(금지 표현·확정 표현·내부 문구·성명). 지시문은 내부 메모에 남긴다. */
export function rewriteContent(p: Page, b: BidDB): { content: string; moved: string[] } {
  let text = p.content;
  const moved: string[] = [];
  text = text.split('\n').filter((ln) => { if (findInternalPhrases(ln).length) { moved.push(ln.trim()); return false; } return true; }).join('\n');
  for (const n of b.bid.settings.maskNames) text = text.split(n).join(maskName(n));
  text = text.replace(/([가-힣]*)이 가능하다/g, '$1에 대응하겠습니다').replace(/([가-힣]*)할 수도 있다/g, '$1하겠습니다').replace(/을 고려하고 있다/g, '을 반영하겠습니다').replace(/에 동의한다/g, '을 준수하겠습니다');
  const bad = findDefiniteClaims({ content: text, cardIds: p.cardIds }, cardsOf());
  for (const h of bad) {
    const plan = h.sentence.replace(/확보했습니다|확보하였습니다/, '확보하겠습니다').replace(/보유하고 있습니다|보유합니다/, '확보하겠습니다').replace(/했습니다|하였습니다/, '하겠습니다').replace(/운영하고 있습니다/, '운영하겠습니다');
    text = text.replace(h.sentence, plan);
  }
  void findForbiddenPhrases; void findUnmaskedNames;
  return { content: text, moved };
}
function applyRewrite(b: BidDB, pageId: string, instruction: string) {
  const p = b.pages.find((x) => x.id === pageId);
  if (!p) throw new Error(`페이지 ${pageId}를 찾을 수 없습니다`);
  const { content, moved } = rewriteContent(p, b);
  p.version += 1; p.content = content; p.updatedAt = now(); p.updatedBy = '내장 예시(AI 다시 쓰기)';
  (b.history[p.id] ??= []).push({ version: p.version, savedAt: now(), savedBy: 'AI 다시 쓰기', head: p.head, content });
  const memo = [instruction && `AI 다시 쓰기 지시: ${instruction}`, ...moved.map((m) => `본문에서 옮김: ${m}`)].filter(Boolean).join('\n');
  if (memo) b.notes[p.id] = [b.notes[p.id], memo].filter(Boolean).join('\n');
}

function applyReview(b: BidDB) {
  const first = b.rounds.length === 0;
  const round = makeRound(b);
  b.rounds.push(round);
  if (first && b.comments.length === 0) {
    const keyOf: Record<string, string> = { 'CM-003': '예산:P11', 'CM-005': '익명:P12', 'CM-006': '표현:P13', 'CM-009': '연도:P06', 'CM-010': '기한:P22' };
    b.comments = clone(fx.comments).map((c) => ({ ...c, ruleKey: keyOf[c.id] }));
  }
  const have = new Set(b.comments.map((c) => c.ruleKey).filter(Boolean));
  for (const v of round.violations) {
    const key = `${v.group}:${v.pageId ?? '-'}`;
    if (have.has(key) || !v.pageId) continue;
    have.add(key);
    b.comments.push({
      id: nextId('CM'), round: round.round, source: '규칙', pageId: v.pageId, severity: v.severity, problem: v.message,
      direction: v.expected ? `${v.expected}로 맞춘다` : '고친다', status: '미처리', reason: '', applied: false, ruleKey: key,
    } as ReviewComment);
  }
}

function applyRehearsal(b: BidDB) {
  const base = clone(fx.rehearsal);
  const old = b.rehearsal;
  const script = base.script.map((s) => { const o = old?.script.find((x) => x.pageId === s.pageId); return o?.edited ? o : s; });
  const qa = base.qa.map((s) => { const o = old?.qa.find((x) => x.id === s.id); return o?.edited ? o : s; });
  const basedOn: Record<string, number> = {};
  for (const s of script) basedOn[s.pageId] = b.pages.find((p) => p.id === s.pageId)?.version ?? 1;
  b.rehearsal = { ...base, script, qa, practice: old?.practice ?? [], limitMinutes: old?.limitMinutes ?? b.bid.settings.presentationMinutes, scriptBasedOn: basedOn };
}

// ---------- 시험 시나리오(반례) ----------
export type Counter = 'R04' | 'S05' | 'R06' | 'T05' | 'S07' | 'S03' | 'FILL_ALL';
export function applyCounterexample(b: BidDB, key: Counter): string {
  const d = getDB();
  switch (key) {
    case 'R04': { const p = b.pages.find((x) => x.id === 'P14'); if (!p) return '초안을 먼저 생성하세요'; p.reqIds = p.reqIds.filter((r) => r !== 'REQ-015'); p.version += 1; (b.history[p.id] ??= []).push({ version: p.version, savedAt: now(), savedBy: '시험 시나리오', head: p.head, content: p.content }); return 'R04: 관광인 홈페이지 개선방안(REQ-015)에 대응하는 페이지를 뺐습니다'; }
    case 'S05': { for (const id of ['P12', 'P13']) { const p = b.pages.find((x) => x.id === id); if (p) p.themeIds = []; } return 'S05: 사업관리 페이지(P12·P13)의 승부 테마를 비웠습니다'; }
    case 'R06': { if (!b.programs) return '전략을 먼저 생성하세요'; b.programs.programs.push({ id: 'NP-03', hotButtonId: 'HB-03', name: '예산·KPI 없는 사업(반례)', definition: '구조가 빠진 신규사업', target: '', content: '내용만 있음', cardIds: [], clientResources: '', budget: [], schedule: '', kpiIds: [], kpiNote: '', indicatorContribution: '', risks: '', source: 'sample' }); return 'R06: 예산·KPI가 빈 신규사업(NP-03)을 추가했습니다'; }
    case 'T05': { if (!b.programs) return '전략을 먼저 생성하세요'; b.programs.ops = { fixedRatio: 61.1, staffCount: 4, nonResidentHours: 1499 }; return 'T05: 정액 61.1%·상근 4명·비상주 1,499시간으로 바꿨습니다'; }
    case 'S07': {
      if (!b.rounds.length) return '검사를 먼저 실행하세요';
      const r = makeRound(b); r.round = b.rounds.length + 1; r.mockEvalRerun = r.mockEval.map((m, i) => (i === 0 ? { ...m, grade: m.grade === '매우우수' ? '보통' : '매우우수', scoreRange: '-' } : m)); b.rounds.push(r); return 'S07: 같은 초안을 다시 채점한 결과 1개 항목이 두 구간 이상 달라지는 회차를 추가했습니다';
    }
    case 'S03': { for (const c of d.cards) if (['CARD-PER-001', 'CARD-PER-002'].includes(c.id)) { c.status = 'unconfirmed'; delete c.confirmedBy; delete c.confirmedAt; } return 'S03: 참가자격 근거 카드를 미확인으로 되돌렸습니다'; }
    case 'FILL_ALL': {
      for (const k of ['analyze', 'fit', 'strategy', 'outline', 'draft', 'review', 'rehearsal'] as JobKind[]) { if (prereq(b, k) === null || k === 'analyze') { if (k === 'analyze' && !b.sources.some((s) => s.kind === 'RFP' && s.status !== 'failed')) continue; applyJob(b, { id: '-', kind: k, bidId: b.bid.id, status: 'running', message: '', startedAt: now() }); } }
      void orderedPages; void buildCrosswalk; void requirementsWithPages; void runRuleChecks;
      return '모든 단계의 예시 결과를 채웠습니다';
    }
  }
}
