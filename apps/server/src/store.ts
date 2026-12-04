// 작업 폴더 저장소 (BE-01): PLAN v1.1 8.2 구조를 읽고 쓴다. 원자적 저장(임시 파일 → 이름 바꾸기), 페이지 판 이력, 원본 보존.
import fs from 'node:fs';
import path from 'node:path';
import * as fx from '@jm/fixtures';
import type {
  Analysis, Bid, BidResult, BidSource, CapabilityCard, DecisionState, ExportFile, Fit, Job, MatrixCell, Memo, NewProgramsDoc, Outline,
  Page, PageVersion, Rehearsal, ReviewComment, ReviewRound, WinTheme, BusinessArea,
} from '@jm/shared';
import { HttpError, bad, conflict } from './http';

export const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
export const now = () => new Date().toISOString();

export interface BidDB {
  dir: string; // 폴더 이름(입찰명)
  bid: Bid; sources: BidSource[]; memo: Memo;
  analysis: Analysis | null; fit: Fit | null; matrix: MatrixCell[] | null; themes: WinTheme[] | null; programs: NewProgramsDoc | null;
  outline: Outline | null; pages: Page[]; notes: Record<string, string>; history: Record<string, PageVersion[]>;
  rounds: ReviewRound[]; comments: ReviewComment[]; rehearsal: Rehearsal | null; rehearsalPrev: Rehearsal | null;
  decisions: DecisionState; exports: ExportFile[]; jobs: Job[]; result: BidResult | null; needs: string[];
  changes: unknown[]; // 전년 대비 변경 대조표
}

export const emptyDecisions = (): DecisionState => ({ history: [], current: {}, recheck: [], g5: {}, excludedCardIds: [], heldCardIds: [] });

// ---------- 안전한 파일 쓰기 ----------
export function atomicWrite(file: string, data: string | Buffer) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try { if (typeof data === 'string') fs.writeSync(fd, data); else fs.writeSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}

/** 작업 폴더 밖으로 나가는 경로를 막는다 (BE-17) */
export function inside(root: string, ...parts: string[]): string {
  const full = path.resolve(root, ...parts);
  const base = path.resolve(root);
  if (full !== base && !full.startsWith(base + path.sep)) throw new HttpError(400, 'PATH_ESCAPE', '작업 폴더 밖의 경로는 사용할 수 없습니다');
  return full;
}
const BAD_NAME = /[\\/:*?"<>|\x00-\x1f]|\.\./;
export function safeName(name: string): string {
  const n = name.trim();
  if (!n) throw bad('이름이 비어 있습니다', { name: '이름을 입력하세요' });
  if (BAD_NAME.test(n) || n.startsWith('.') || n.endsWith('.')) throw bad('이름에 경로 문자(/ \\ : * ? " < > | ..)를 쓸 수 없습니다', { name: '경로 문자는 쓸 수 없습니다' });
  if (n.length > 80) throw bad('이름이 너무 깁니다(80자 이하)', { name: '80자 이하' });
  return n;
}

const sub = { source: 'source', analysis: '1-analysis', strategy: '2-strategy', draft: '3-draft', review: '4-review', out: 'out' } as const;

export class Store {
  bids = new Map<string, BidDB>(); // bidId → BidDB
  cards: CapabilityCard[] = [];
  areas: BusinessArea[] = [];
  seq = 1;
  private written = new Map<string, string>(); // 파일 → 마지막으로 쓴 내용(변경 없으면 다시 쓰지 않음)
  constructor(public root: string) {
    fs.mkdirSync(root, { recursive: true });
    for (const d of ['bids', 'knowledge/jm-profile/cards', 'knowledge/lessons', '.logs']) fs.mkdirSync(path.join(root, d), { recursive: true });
    this.load();
  }

  p(...parts: string[]) { return inside(this.root, ...parts); }
  bidPath(b: BidDB, ...parts: string[]) { return inside(this.root, 'bids', b.dir, ...parts); }

  nextId(prefix: string) { const id = `${prefix}-${String(this.seq++).padStart(4, '0')}`; this.writeJson('.seq.json', { seq: this.seq }); return id; }

  private writeText(file: string, text: string) {
    const abs = this.p(file);
    if (this.written.get(abs) === text) return;
    atomicWrite(abs, text); this.written.set(abs, text);
  }
  writeJson(file: string, data: unknown) { this.writeText(file, JSON.stringify(data, null, 2)); }
  private readJson<T>(abs: string, dflt: T): T {
    try { const t = fs.readFileSync(abs, 'utf8'); this.written.set(abs, t); return JSON.parse(t) as T; } catch { return dflt; }
  }

  // ---------- 불러오기 ----------
  private load() {
    this.seq = this.readJson<{ seq: number }>(this.p('.seq.json'), { seq: 1 }).seq;
    const cdir = this.p('knowledge/jm-profile/cards');
    this.cards = fs.readdirSync(cdir).filter((f) => f.endsWith('.json')).map((f) => this.readJson<CapabilityCard | null>(path.join(cdir, f), null)).filter(Boolean) as CapabilityCard[];
    this.areas = this.readJson<BusinessArea[]>(this.p('knowledge/jm-profile/business-areas.json'), []);
    if (!this.areas.length) { this.areas = clone(fx.areas); this.persistProfile(); }
    // 새 작업 폴더에는 내장 예시 카드(출처 sample)를 한 번만 넣는다. 예시 입찰과 시험을 위한 것이며 JM_NO_SEED=1이면 건너뛴다
    const marker = this.p('knowledge/jm-profile/.seeded');
    if (!fs.existsSync(marker) && !this.cards.length && !process.env.JM_NO_SEED) { this.cards = clone(fx.cards); this.persistProfile(); atomicWrite(marker, now()); }
    const bdir = this.p('bids');
    for (const d of fs.readdirSync(bdir)) {
      const bj = path.join(bdir, d, 'bid.json');
      if (!fs.existsSync(bj)) continue;
      const b = this.loadBid(d);
      if (b) this.bids.set(b.bid.id, b);
    }
  }

  private loadBid(dir: string): BidDB | null {
    const R = (...p: string[]) => path.join(this.root, 'bids', dir, ...p);
    const bid = this.readJson<Bid | null>(R('bid.json'), null); if (!bid) return null;
    const b: BidDB = {
      dir, bid, sources: this.readJson(R(sub.source, 'index.json'), []), memo: this.readJson(R('memo.json'), { text: '' }),
      analysis: this.readJson(R(sub.analysis, 'analysis.json'), null), fit: this.readJson(R(sub.strategy, 'fit.json'), null),
      matrix: this.readJson(R(sub.strategy, 'matrix.json'), null), themes: this.readJson(R(sub.strategy, 'win-themes.json'), null),
      programs: this.readJson(R(sub.strategy, 'new-programs.json'), null), outline: this.readJson(R(sub.draft, 'outline.json'), null),
      pages: [], notes: {}, history: {}, rounds: [], comments: this.readJson(R(sub.review, 'comments.json'), []),
      rehearsal: this.readJson(R(sub.review, 'rehearsal', 'rehearsal.json'), null), rehearsalPrev: this.readJson(R(sub.review, 'rehearsal', 'rehearsal.prev.json'), null),
      decisions: this.readJson(R('decisions-state.json'), emptyDecisions()), exports: this.readJson(R('out', 'exports.json'), []),
      jobs: [], result: this.readJson(R('result.json'), null), needs: this.readJson(R('needs.json'), []), changes: this.readJson(R(sub.analysis, 'changes.json'), []),
    };
    const dd = R(sub.draft);
    if (fs.existsSync(dd)) {
      for (const f of fs.readdirSync(dd).filter((x) => /^P\d+\.json$/.test(x)).sort()) {
        const id = f.replace('.json', '');
        const meta = this.readJson<Omit<Page, 'content'>>(path.join(dd, f), null as never);
        if (!meta) continue;
        let content = ''; try { content = fs.readFileSync(path.join(dd, `${id}.md`), 'utf8'); this.written.set(path.join(dd, `${id}.md`), content); } catch { /* 본문 없음 */ }
        b.pages.push({ ...meta, content } as Page);
        try { b.notes[id] = fs.readFileSync(path.join(dd, 'notes', `${id}.notes.md`), 'utf8'); this.written.set(path.join(dd, 'notes', `${id}.notes.md`), b.notes[id]); } catch { /* 메모 없음 */ }
        const hd = path.join(dd, '.history');
        b.history[id] = fs.existsSync(hd) ? fs.readdirSync(hd).filter((x) => x.startsWith(`${id}.v`)).sort().map((x) => this.readJson<PageVersion>(path.join(hd, x), null as never)).filter(Boolean) : [];
      }
    }
    const rd = R(sub.review);
    if (fs.existsSync(rd)) b.rounds = fs.readdirSync(rd).filter((x) => /^round-\d+\.json$/.test(x)).sort().map((x) => this.readJson<ReviewRound>(path.join(rd, x), null as never)).filter(Boolean);
    const jd = R('.jobs');
    if (fs.existsSync(jd)) {
      for (const f of fs.readdirSync(jd).filter((x) => x.endsWith('.job.json'))) {
        const j = this.readJson<Job | null>(path.join(jd, f), null); if (!j) continue;
        // 서버 재시작 후 진행 중이던 작업은 실패로 표시한다 (10장 작업 유실)
        if (j.status === 'queued' || j.status === 'running') { j.status = 'failed'; j.error = '서버가 다시 시작되어 중단되었습니다. 다시 실행하세요'; j.message = '실패'; j.finishedAt = now(); }
        b.jobs.push(j);
      }
      b.jobs.sort((a, c) => a.startedAt.localeCompare(c.startedAt));
    }
    return b;
  }

  // ---------- 저장 ----------
  persistProfile() {
    this.writeJson('knowledge/jm-profile/business-areas.json', this.areas);
    const dir = this.p('knowledge/jm-profile/cards');
    const ids = new Set(this.cards.map((c) => `${c.id}.json`));
    for (const f of fs.readdirSync(dir)) if (f.endsWith('.json') && !ids.has(f)) { fs.unlinkSync(path.join(dir, f)); this.written.delete(path.join(dir, f)); }
    for (const c of this.cards) this.writeJson(`knowledge/jm-profile/cards/${c.id}.json`, c);
  }

  /** 입찰 폴더의 모든 파일을 현재 메모리 상태로 맞춘다. 바뀐 파일만 쓴다. */
  persist(b: BidDB) {
    const W = (rel: string, data: unknown) => this.writeJson(`bids/${b.dir}/${rel}`, data);
    const T = (rel: string, text: string) => this.writeText(`bids/${b.dir}/${rel}`, text);
    W('bid.json', b.bid); W('memo.json', b.memo); W(`${sub.source}/index.json`, b.sources);
    if (b.analysis) W(`${sub.analysis}/analysis.json`, b.analysis);
    W(`${sub.analysis}/changes.json`, b.changes);
    if (b.fit) W(`${sub.strategy}/fit.json`, b.fit);
    if (b.matrix) W(`${sub.strategy}/matrix.json`, b.matrix);
    if (b.themes) W(`${sub.strategy}/win-themes.json`, b.themes);
    if (b.programs) W(`${sub.strategy}/new-programs.json`, b.programs);
    if (b.outline) W(`${sub.draft}/outline.json`, b.outline);
    const keep = new Set<string>();
    for (const { content, ...meta } of b.pages) {
      keep.add(meta.id);
      W(`${sub.draft}/${meta.id}.json`, meta); T(`${sub.draft}/${meta.id}.md`, content);
      T(`${sub.draft}/notes/${meta.id}.notes.md`, b.notes[meta.id] ?? '');
      for (const v of b.history[meta.id] ?? []) {
        const rel = `${sub.draft}/.history/${meta.id}.v${String(v.version).padStart(3, '0')}.json`;
        if (!fs.existsSync(this.p(`bids/${b.dir}/${rel}`))) W(rel, v);
      }
    }
    // 목차에서 빠진 페이지 파일은 지운다(이력은 남긴다)
    const dd = this.bidPath(b, sub.draft);
    if (fs.existsSync(dd)) for (const f of fs.readdirSync(dd)) { const m = /^(P\d+)\.(json|md)$/.exec(f); if (m && !keep.has(m[1])) { fs.unlinkSync(path.join(dd, f)); this.written.delete(path.join(dd, f)); } }
    for (const r of b.rounds) W(`${sub.review}/round-${String(r.round).padStart(2, '0')}.json`, r);
    W(`${sub.review}/comments.json`, b.comments);
    if (b.rehearsal) W(`${sub.review}/rehearsal/rehearsal.json`, b.rehearsal);
    if (b.rehearsalPrev) W(`${sub.review}/rehearsal/rehearsal.prev.json`, b.rehearsalPrev);
    W('decisions-state.json', b.decisions);
    // decisions.jsonl: 추가 전용. 이미 있는 줄 수 이후만 덧붙인다 (BE-14)
    const dj = this.bidPath(b, 'decisions.jsonl');
    const have = fs.existsSync(dj) ? fs.readFileSync(dj, 'utf8').split('\n').filter(Boolean).length : 0;
    if (b.decisions.history.length > have) fs.appendFileSync(dj, b.decisions.history.slice(have).map((d) => JSON.stringify(d)).join('\n') + '\n');
    W('out/exports.json', b.exports); W('needs.json', b.needs);
    if (b.result) W('result.json', b.result);
    for (const j of b.jobs) W(`.jobs/${j.id}.job.json`, j);
  }

  // ---------- 입찰 생성 ----------
  createBid(input: { name: string; client?: string; rfpYear?: number; deadline: string; announceDate?: string; isSample?: boolean }, settings = clone(fx.settings)): BidDB {
    const name = safeName(input.name);
    if ([...this.bids.values()].some((x) => x.dir.toLowerCase() === name.toLowerCase())) throw conflict('DUPLICATE', `같은 이름의 입찰이 이미 있습니다: ${name}`);
    const dir = name;
    const id = this.nextId('BID');
    const bid: Bid = {
      id, name, client: input.client ?? '', rfpYear: input.rfpYear ?? new Date().getFullYear(), deadline: input.deadline, announceDate: input.announceDate || undefined,
      stage: 1, stageStatus: { '1': 'active', '2': 'waiting', '3': 'waiting', '4': 'waiting' }, isSample: !!input.isSample, settings, updatedAt: now(),
    };
    const b: BidDB = {
      dir, bid, sources: [], memo: { text: '' }, analysis: null, fit: null, matrix: null, themes: null, programs: null, outline: null, pages: [], notes: {}, history: {},
      rounds: [], comments: [], rehearsal: null, rehearsalPrev: null, decisions: emptyDecisions(), exports: [], jobs: [], result: null, needs: [], changes: [],
    };
    for (const d of Object.values(sub)) fs.mkdirSync(this.bidPath(b, d), { recursive: true });
    fs.mkdirSync(this.bidPath(b, '.jobs'), { recursive: true });
    fs.writeFileSync(this.bidPath(b, 'decisions.jsonl'), '', { flag: 'a' });
    this.bids.set(id, b); this.persist(b);
    return b;
  }

  get(id: string): BidDB | undefined { return this.bids.get(id); }
}
