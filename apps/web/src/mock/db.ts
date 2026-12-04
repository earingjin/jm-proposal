// 목업 데이터베이스: 브라우저 localStorage에 저장한다. 픽스처는 이 mock/ 폴더 안에서만 읽는다 (PRD 2.3-①).
import * as fx from '@jm/fixtures';
import type {
  Analysis, Bid, BidResult, BidSource, CapabilityCard, DecisionState, ExportFile, Fit, Job, MatrixCell, Memo,
  NewProgramsDoc, Outline, Page, PageVersion, Rehearsal, ReviewComment, ReviewRound, WinTheme,
} from '@jm/shared';

export interface BidDB {
  bid: Bid; sources: BidSource[]; memo: Memo;
  analysis: Analysis | null; fit: Fit | null; matrix: MatrixCell[] | null; themes: WinTheme[] | null; programs: NewProgramsDoc | null;
  outline: Outline | null; pages: Page[]; notes: Record<string, string>; history: Record<string, PageVersion[]>;
  rounds: ReviewRound[]; comments: ReviewComment[]; rehearsal: Rehearsal | null;
  decisions: DecisionState; exports: ExportFile[]; jobs: Job[]; result: BidResult | null;
  needs: string[]; // 시연용: 사람이 요청한 확인 필요 항목(추가 자료 요청 등)
}
export interface DB { bids: Record<string, BidDB>; order: string[]; cards: CapabilityCard[]; seq: number }

const KEY = 'jm-mock-db-v1';
export const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
export const now = () => new Date().toISOString();

let db: DB | null = null;
export function getDB(): DB {
  if (db) return db;
  try { const raw = localStorage.getItem(KEY); if (raw) { db = JSON.parse(raw) as DB; return db; } } catch { /* 새로 만든다 */ }
  db = { bids: {}, order: [], cards: clone(fx.cards), seq: 1 };
  return db;
}
export function save() { try { localStorage.setItem(KEY, JSON.stringify(getDB())); } catch { /* 용량 초과는 무시 */ } }
export function resetDB() { localStorage.removeItem(KEY); db = null; }
export function nextId(prefix: string) { const d = getDB(); return `${prefix}-${String(d.seq++).padStart(4, '0')}`; }

export const emptyDecisions = (): DecisionState => ({ history: [], current: {}, recheck: [], g5: {}, excludedCardIds: [], heldCardIds: [] });

export function newBidDB(bid: Bid): BidDB {
  return {
    bid, sources: [], memo: { text: '' }, analysis: null, fit: null, matrix: null, themes: null, programs: null,
    outline: null, pages: [], notes: {}, history: {}, rounds: [], comments: [], rehearsal: null,
    decisions: emptyDecisions(), exports: [], jobs: [], result: null, needs: [],
  };
}

export function createSampleBid(): BidDB {
  const d = getDB();
  const id = nextId('BID');
  const deadline = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  const ann = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
  const bid: Bid = { ...clone(fx.bidBase), id, deadline, announceDate: ann, updatedAt: now(), settings: clone(fx.settings) };
  const b = newBidDB(bid);
  b.sources = clone(fx.sampleSources);
  d.bids[id] = b; d.order.unshift(id); save();
  return b;
}

/** 시연용: 한 번에 모든 단계를 채운다 (설정 > 시험 시나리오). */
export function seedPages(b: BidDB, overwriteAll = true) {
  for (const p of fx.pages) {
    const ex = b.pages.find((x) => x.id === p.id);
    if (ex && !overwriteAll && ex.source === 'human') continue;
    const np = clone(p);
    if (ex) b.pages[b.pages.indexOf(ex)] = { ...np, version: ex.version };
    else b.pages.push(np);
    if (!b.history[p.id]) b.history[p.id] = [{ version: 1, savedAt: now(), savedBy: '내장 예시', head: p.head, content: p.content }];
  }
  b.notes = { ...clone(fx.notes), ...b.notes };
}

export { fx };
