// 목업 API: PRD 9장 계약과 같은 경로·형식으로 응답한다.
import {
  buildCrosswalk, checkBudget, countPages, nextAction, pageStatus, themeComplete, themeAllPass, trackThemes, leverRanking,
} from '@jm/shared';
import type {
  AppSettings, BidListItem, BidResult, BidSource, CapabilityCard, CardStatusRequest, CardType, DecisionKind, DecisionRequest, ExportFile,
  JobRequest, MatrixCell, Memo, NewProgramsDoc, Outline, Page, Rehearsal, ReviewComment, WinTheme,
} from '@jm/shared';
import { type BidDB, clone, createSampleBid, fx, getDB, newBidDB, nextId, now, save } from './db';
import {
  computeFit, cardsOf, exitCriteriaFor, isExcluded, orderedPages, overviewOf, requirementsWithPages, usableCard,
} from './compute';
import { cancelJob, prereq, startJob, tickJobs } from './jobs';
import { getScenario } from './scenario';

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
}
const bad = (message: string, fields?: Record<string, string>) => new HttpError(400, 'VALIDATION', message, fields ? { fields } : undefined);
const notFound = (what: string) => new HttpError(404, 'NOT_FOUND', `${what}을(를) 찾을 수 없습니다`);

interface Ctx { params: Record<string, string>; body: any; query: URLSearchParams; form?: FormData } // eslint-disable-line @typescript-eslint/no-explicit-any
type Handler = (c: Ctx) => unknown;
const routes: { method: string; re: RegExp; keys: string[]; h: Handler }[] = [];
function route(method: string, path: string, h: Handler) {
  const keys: string[] = [];
  const re = new RegExp('^' + path.replace(/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, h });
}
export function match(method: string, path: string) {
  for (const r of routes) { if (r.method !== method) continue; const m = r.re.exec(path); if (m) return { h: r.h, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) }; }
  return null;
}

const bidOf = (id: string): BidDB => { const b = getDB().bids[id]; if (!b) throw notFound('입찰'); return b; };
const open = (b: BidDB) => { if (b.bid.closed) throw new HttpError(423, 'LOCKED', '종료된 입찰은 편집할 수 없습니다'); return b; };
const touch = (b: BidDB) => { b.bid.updatedAt = now(); save(); };
const pageOf = (b: BidDB, id: string) => { const p = b.pages.find((x) => x.id === id); if (!p) throw notFound('페이지'); return p; };
const need = <T,>(x: T | null | undefined, what: string): T => { if (x == null) throw new HttpError(409, 'NOT_READY', `${what}이(가) 아직 없습니다. 먼저 해당 작업을 실행하세요`); return x; };
function listGuard(): 'empty' | null {
  const s = getScenario().list;
  if (s === 'error') throw new HttpError(500, 'MOCK_ERROR', '목업 오류 시나리오: 서버가 응답하지 않습니다');
  return s === 'empty' ? 'empty' : null;
}

// ---------- 9.1 입찰·자료 ----------
route('GET', '/bids', () => {
  if (listGuard()) return [];
  const d = getDB();
  return d.order.map((id) => { const b = d.bids[id]; const o = overviewOf(b); return { ...b.bid, nextLabel: o.next.label } as BidListItem; });
});
route('POST', '/bids', ({ body }) => {
  const f: Record<string, string> = {};
  if (!String(body.name ?? '').trim()) f.name = '입찰 이름을 입력하세요';
  if (!String(body.deadline ?? '').trim()) f.deadline = '마감일을 입력하세요';
  if (Object.keys(f).length) throw bad('입력값을 확인하세요', f);
  if (/[\\/]|\.\./.test(body.name)) throw bad('입찰 이름에 경로 문자(/ \\ ..)를 쓸 수 없습니다', { name: '경로 문자는 쓸 수 없습니다' });
  const d = getDB(); const id = nextId('BID');
  const b = newBidDB({
    id, name: body.name.trim(), client: body.client ?? '', rfpYear: Number(body.rfpYear) || new Date().getFullYear(), deadline: body.deadline, announceDate: body.announceDate || undefined,
    stage: 1, stageStatus: { '1': 'active', '2': 'waiting', '3': 'waiting', '4': 'waiting' }, isSample: false, settings: clone(fx.settings), updatedAt: now(),
  });
  d.bids[id] = b; d.order.unshift(id); save();
  return b.bid;
});
route('POST', '/bids/sample', () => { const b = createSampleBid(); return b.bid; });
route('GET', '/bids/:bidId', ({ params }) => { const b = bidOf(params.bidId); const o = overviewOf(b); save(); return o; });
route('PATCH', '/bids/:bidId', ({ params, body }) => {
  const b = open(bidOf(params.bidId));
  for (const k of ['name', 'client', 'deadline', 'announceDate'] as const) if (body[k] !== undefined) (b.bid as unknown as Record<string, unknown>)[k] = body[k];
  if (!b.bid.name.trim() || !b.bid.deadline) throw bad('이름과 마감일은 비울 수 없습니다');
  touch(b); return b.bid;
});
route('GET', '/bids/:bidId/sources', ({ params }) => bidOf(params.bidId).sources);
const EXTS = ['pdf', 'docx', 'pptx', 'hwp']; const MAX_MB = 30;
route('POST', '/bids/:bidId/sources', ({ params, form }) => {
  const b = open(bidOf(params.bidId));
  const file = form?.get('file') as File | null;
  if (!file) throw bad('파일이 없습니다');
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!EXTS.includes(ext)) throw bad(`허용하지 않는 형식입니다(.${ext}). PDF·DOCX·PPTX·HWP만 올릴 수 있습니다`, { file: '허용하지 않는 형식' });
  if (file.size > MAX_MB * 1024 * 1024) throw bad(`파일이 너무 큽니다. 최대 ${MAX_MB}MB까지 올릴 수 있습니다`, { file: '크기 초과' });
  const kind = (String(form?.get('kind') ?? 'RFP')) as BidSource['kind'];
  const sc = getScenario();
  const dup = b.sources.find((s) => s.fileName === file.name);
  const src: BidSource = {
    id: nextId('SRC'), fileName: file.name, kind, edition: String(form?.get('edition') ?? b.bid.rfpYear), pageCount: ext === 'hwp' ? null : ext === 'pdf' ? 27 : ext === 'pptx' ? 30 : 12,
    status: ext === 'hwp' ? 'failed' : sc.partialExtract ? 'partial' : 'done', missingPages: ext !== 'hwp' && sc.partialExtract ? [3, 7, 18] : [],
    note: ext === 'hwp' ? 'HWP는 추출하지 않습니다. PDF 변환본을 함께 올려 주세요' : dup ? '같은 이름 파일이 있어 새 판으로 저장했습니다(원본은 지우지 않음)' : undefined,
  };
  b.sources.push(src); touch(b); return src;
});
route('GET', '/bids/:bidId/sources/:sourceId/pages/:page', ({ params }) => {
  const b = bidOf(params.bidId); const page = Number(params.page);
  const qs: string[] = [];
  for (const list of [b.analysis?.hotButtons, b.analysis?.requirements, b.analysis?.evalItems, b.analysis?.kpis, b.analysis?.checklists] as ({ rfpRef: { pdfPage: number | null; printedPage: number | null; quote?: string } | null }[] | undefined)[])
    for (const it of list ?? []) if (it.rfpRef?.pdfPage === page && it.rfpRef.quote) qs.push(it.rfpRef.quote);
  return { page, text: qs.length ? [...new Set(qs)].join('\n') : '(이 쪽의 추출 텍스트가 없습니다)' };
});
route('GET', '/bids/:bidId/memo', ({ params }) => bidOf(params.bidId).memo);
route('PUT', '/bids/:bidId/memo', ({ params, body }) => { const b = open(bidOf(params.bidId)); b.memo = { text: String(body.text ?? ''), updatedAt: now() } as Memo; touch(b); return b.memo; });

// ---------- 9.2 작업 ----------
route('POST', '/bids/:bidId/jobs', ({ params, body }) => {
  const b = open(bidOf(params.bidId)); const r = body as JobRequest;
  const why = prereq(b, r.kind); if (why) throw new HttpError(409, 'PREREQ', why);
  if (r.kind === 'rewrite' && !r.pageId) throw bad('rewrite에는 pageId가 필요합니다');
  return startJob(b, r.kind, { ...(r.pageId ? { pageId: r.pageId } : {}), ...(r.instruction ? { instruction: r.instruction } : {}) });
});
route('GET', '/bids/:bidId/jobs', ({ params }) => [...bidOf(params.bidId).jobs].reverse());
route('GET', '/jobs/:jobId', ({ params }) => {
  tickJobs();
  for (const b of Object.values(getDB().bids)) { const j = b.jobs.find((x) => x.id === params.jobId); if (j) return j; }
  throw notFound('작업');
});
route('POST', '/jobs/:jobId/cancel', ({ params }) => {
  for (const b of Object.values(getDB().bids)) { const j = b.jobs.find((x) => x.id === params.jobId); if (j) { cancelJob(j); return j; } }
  throw notFound('작업');
});

// ---------- 9.3 분석 ----------
route('GET', '/bids/:bidId/analysis', ({ params }) => {
  const b = bidOf(params.bidId);
  if (!b.analysis) return null;
  return { ...b.analysis, requirements: requirementsWithPages(b) };
});
route('PATCH', '/bids/:bidId/analysis/:kind/:itemId', ({ params, body }) => {
  const b = open(bidOf(params.bidId)); const a = need(b.analysis, '분석 결과');
  const { kind, itemId } = params;
  if (kind === 'purpose') { Object.assign(a.purpose, body, { source: 'human' }); touch(b); return a.purpose; }
  const list = (a as unknown as Record<string, { id: string; source: string }[]>)[kind];
  if (!Array.isArray(list)) throw bad(`알 수 없는 종류: ${kind}`);
  const it = list.find((x) => x.id === itemId); if (!it) throw notFound('항목');
  Object.assign(it, body, { source: kind === 'checklists' && Object.keys(body).every((k) => k === 'state') ? it.source : 'human', updatedAt: now(), updatedBy: '사람 입력' });
  a.diffs = (a.diffs ?? []).filter((x) => !(x.kind === kind && x.itemId === itemId));
  touch(b); return it;
});
route('GET', '/bids/:bidId/analysis/changes', () => []);

// ---------- 9.4 역량 프로파일 ----------
route('GET', '/profile/areas', () => fx.areas);
route('GET', '/profile/cards', ({ query }) => {
  if (listGuard()) return [];
  let list = cardsOf();
  const f = (k: string) => query.get(k);
  if (f('type')) list = list.filter((c) => c.type === f('type'));
  if (f('area')) list = list.filter((c) => c.areaId === f('area'));
  if (f('status')) list = list.filter((c) => c.status === f('status'));
  if (f('usage')) list = list.filter((c) => c.usage === f('usage'));
  if (f('entity')) list = list.filter((c) => c.entity === f('entity'));
  return list;
});
const TYPES: CardType[] = ['수행실적', '인프라', '인력', '프로그램', '인증', '네트워크', '성과', '연구'];
function validateCard(b: Partial<CapabilityCard>, partial = false) {
  const f: Record<string, string> = {};
  const req = (k: keyof CapabilityCard, msg: string) => { if (!partial || b[k] !== undefined) if (!String(b[k] ?? '').trim()) f[k] = msg; };
  req('claim', '주장 문장을 입력하세요'); req('asOf', '기준일(YYYY-MM)을 입력하세요'); req('areaId', '사업영역을 선택하세요');
  if (!partial && !TYPES.includes(b.type as CardType)) f.type = '유형을 선택하세요';
  if (b.type === '프로그램' && !partial && !b.programState) f.programState = '프로그램은 운영 상태(정식·시범·개발 중)가 필요합니다';
  if (b.entity === '관계사' && !String(b.entityName ?? '').trim()) f.entityName = '관계사 이름을 입력하세요';
  if (Object.keys(f).length) throw bad('입력값을 확인하세요', f);
}
route('POST', '/profile/cards', ({ body }) => {
  validateCard(body);
  const d = getDB();
  const prefix = ({ 수행실적: 'PER', 인프라: 'INF', 인력: 'STF', 프로그램: 'PRG', 인증: 'CRT', 네트워크: 'NET', 성과: 'RES', 연구: 'RSC' } as Record<string, string>)[body.type];
  const n = d.cards.filter((c) => c.id.startsWith(`CARD-${prefix}-`)).length + 1;
  const c: CapabilityCard = {
    id: `CARD-${prefix}-${String(n).padStart(3, '0')}`, type: body.type, areaId: body.areaId, claim: body.claim, entity: body.entity ?? 'JM', entityName: body.entityName, asOf: body.asOf, numbers: body.numbers,
    evidenceLoc: body.evidenceLoc ?? '', status: 'unconfirmed', usage: body.usage ?? '일반 경험', externalAiAllowed: body.externalAiAllowed ?? true, programState: body.programState, source: 'human', updatedAt: now(), updatedBy: '사람 입력',
  };
  d.cards.push(c); save(); return c;
});
function usagesOf(id: string) {
  const out: { bidId: string; bidName: string; kind: string; refId: string }[] = [];
  for (const b of Object.values(getDB().bids)) {
    const add = (kind: string, refId: string) => out.push({ bidId: b.bid.id, bidName: b.bid.name, kind, refId });
    b.matrix?.forEach((m) => m.cardIds.includes(id) && add('매트릭스', m.evalItemId));
    b.themes?.forEach((t) => t.cardIds.includes(id) && add('테마', t.id));
    b.pages.forEach((p) => p.cardIds.includes(id) && add('페이지', p.id));
    b.fit?.items.forEach((i) => i.cardIds.includes(id) && add('적합도', i.key));
  }
  return out;
}
route('GET', '/profile/cards/:cardId', ({ params }) => { const c = cardsOf().find((x) => x.id === params.cardId); if (!c) throw notFound('카드'); return { ...c, usages: usagesOf(c.id) }; });
route('PATCH', '/profile/cards/:cardId', ({ params, body }) => {
  const c = cardsOf().find((x) => x.id === params.cardId); if (!c) throw notFound('카드');
  const { status, confirmedBy, confirmedAt, id, ...rest } = body; void status; void confirmedBy; void confirmedAt; void id; // 상태는 status API로만 바꾼다
  validateCard({ ...c, ...rest });
  Object.assign(c, rest, { updatedAt: now(), updatedBy: '사람 입력' }); save(); return c;
});
route('DELETE', '/profile/cards/:cardId', ({ params }) => {
  const c = cardsOf().find((x) => x.id === params.cardId); if (!c) throw notFound('카드');
  const u = usagesOf(c.id);
  if (u.length) throw new HttpError(409, 'IN_USE', '사용 중인 카드는 지울 수 없습니다. 대신 「사용 금지」로 바꾸세요', { usages: u });
  const d = getDB(); d.cards = d.cards.filter((x) => x.id !== c.id); save(); return { ok: true };
});
route('POST', '/profile/cards/:cardId/status', ({ params, body }) => {
  const c = cardsOf().find((x) => x.id === params.cardId); if (!c) throw notFound('카드');
  const r = body as CardStatusRequest;
  if (r.status === 'confirmed') {
    const f: Record<string, string> = {};
    if (!r.confirmedBy?.trim()) f.confirmedBy = '확인자를 입력하세요';
    if (!r.confirmedAt?.trim()) f.confirmedAt = '확인일을 입력하세요';
    if (!(r.evidenceLoc ?? c.evidenceLoc).trim()) f.evidenceLoc = '증빙 위치를 입력하세요';
    if (Object.keys(f).length) throw bad('「확인됨」으로 바꾸려면 확인자·확인일·증빙 위치가 필요합니다', f);
    Object.assign(c, { status: 'confirmed', confirmedBy: r.confirmedBy, confirmedAt: r.confirmedAt, evidenceLoc: r.evidenceLoc ?? c.evidenceLoc });
  } else { c.status = r.status; delete c.confirmedBy; delete c.confirmedAt; }
  c.updatedAt = now(); c.updatedBy = '사람 입력'; save(); return c;
});
route('GET', '/profile/conflicts', () => {
  const g = new Map<string, CapabilityCard[]>();
  for (const c of cardsOf()) { const m = /^(.+?):\s*(.+)$/.exec(c.numbers ?? ''); if (m) g.set(m[1], [...(g.get(m[1]) ?? []), c]); }
  return [...g.entries()].filter(([, v]) => new Set(v.map((c) => c.numbers)).size > 1).map(([key, v]) => ({ key, cardIds: v.map((c) => c.id), values: v.map((c) => c.numbers) }));
});

// ---------- 9.5 전략 ----------
route('GET', '/bids/:bidId/fit', ({ params }) => computeFit(bidOf(params.bidId)));
route('GET', '/bids/:bidId/matrix', ({ params }) => bidOf(params.bidId).matrix);
route('PUT', '/bids/:bidId/matrix', ({ params, body }) => {
  const b = open(bidOf(params.bidId)); need(b.matrix, '매트릭스');
  const cells = body as MatrixCell[];
  for (const c of cells) for (const id of c.cardIds) {
    const card = cardsOf().find((x) => x.id === id);
    if (!card) throw bad(`카드 ${id}를 찾을 수 없습니다`);
    if (card.status === 'banned') throw bad(`사용 금지 카드(${id})는 연결할 수 없습니다`);
    if (isExcluded(b, id)) throw bad(`G2에서 제외한 카드(${id})는 연결할 수 없습니다`);
  }
  b.matrix = cells.map((c) => ({ ...c, source: 'human' as const }));
  touch(b); return b.matrix;
});
route('POST', '/bids/:bidId/needs', ({ params, body }) => { const b = open(bidOf(params.bidId)); const t = String(body.text ?? '').trim(); if (t && !b.needs.includes(t)) b.needs.push(t); touch(b); return b.needs; });
route('GET', '/bids/:bidId/win-themes', ({ params }) => bidOf(params.bidId).themes);
route('PUT', '/bids/:bidId/win-themes', ({ params, body }) => {
  const b = open(bidOf(params.bidId)); const old = need(b.themes, '승부 테마');
  const next = body as WinTheme[];
  const sel = next.filter((t) => t.selected);
  if (sel.length > 3) throw bad('승부 테마는 3개까지만 선택할 수 있습니다');
  for (const t of sel) {
    if (!themeComplete(t).complete) throw bad(`테마 ${t.id}: 5칸이 모두 차야 선택할 수 있습니다 (빈 칸: ${themeComplete(t).missing.join(', ')})`);
    if (!themeAllPass(t)) throw bad(`테마 ${t.id}: 차별화 검증 4문항을 모두 통과해야 선택할 수 있습니다`);
  }
  for (const t of next) for (const id of t.cardIds) { const c = cardsOf().find((x) => x.id === id); if (c && (c.status === 'banned' || isExcluded(b, id))) throw bad(`테마 ${t.id}: 사용할 수 없는 카드(${id})입니다`); }
  const changed = JSON.stringify(old.map((t) => ({ ...t, source: 0, updatedAt: 0 }))) !== JSON.stringify(next.map((t) => ({ ...t, source: 0, updatedAt: 0 })));
  b.themes = next.map((t) => { const o = old.find((x) => x.id === t.id); return { ...t, source: o && JSON.stringify({ ...o, source: 0, updatedAt: 0 }) === JSON.stringify({ ...t, source: 0, updatedAt: 0 }) ? o.source : ('human' as const), updatedAt: now() }; });
  if (changed && b.decisions.current.G3 && !b.decisions.recheck.includes('G3')) b.decisions.recheck.push('G3');
  touch(b); return b.themes;
});
route('GET', '/bids/:bidId/new-programs', ({ params }) => bidOf(params.bidId).programs);
route('PUT', '/bids/:bidId/new-programs', ({ params, body }) => {
  const b = open(bidOf(params.bidId)); const old = need(b.programs, '신규사업');
  const next = body as NewProgramsDoc;
  const sum = (d: NewProgramsDoc) => JSON.stringify([d.programs.map((p) => p.budget), d.ops]);
  const changed = sum(old) !== sum(next);
  b.programs = { ...next, limit: old.limit, programs: next.programs.map((p) => ({ ...p, source: 'human' as const })) };
  if (changed && b.decisions.current.G4 && !b.decisions.recheck.includes('G4')) b.decisions.recheck.push('G4');
  touch(b); return b.programs;
});
route('POST', '/bids/:bidId/checks/budget', ({ params, body }) => {
  const b = bidOf(params.bidId); const s = b.bid.settings;
  return checkBudget({ items: body.items, limit: body.limit ?? s.newProgramBudgetLimit, fixedRatio: body.fixedRatio, fixedRatioCap: s.fixedRatioCap, staffCount: body.staffCount, minStaff: s.minStaff, nonResidentHours: body.nonResidentHours, minHours: s.minNonResidentHours });
});

// ---------- 9.6 작성 ----------
route('GET', '/bids/:bidId/outline', ({ params }) => bidOf(params.bidId).outline);
route('PUT', '/bids/:bidId/outline', ({ params, body }) => {
  const b = open(bidOf(params.bidId)); need(b.outline, '목차');
  const o = body as Outline;
  if (!o.entries.some((e) => e.kind === 'crosswalk')) throw bad('조견표 페이지는 지울 수 없습니다');
  if (o.entries[0]?.kind !== 'cover' && o.entries.findIndex((e) => e.kind === 'crosswalk') > 3) throw bad('조견표는 첫 장 근처에 있어야 합니다');
  if (o.entries.some((e) => !Number.isFinite(e.pages) || e.pages < 0)) throw bad('쪽수는 0 이상의 숫자여야 합니다');
  b.outline = { entries: o.entries, source: 'human' };
  const ids = new Set(o.entries.filter((e) => e.kind === 'body').map((e) => e.id));
  b.pages = b.pages.filter((p) => ids.has(p.id));
  for (const e of o.entries) {
    if (e.kind !== 'body') continue;
    const p = b.pages.find((x) => x.id === e.id);
    if (p) { p.title = e.title; p.evalItemId = e.evalItemId; }
    else { b.pages.push({ id: e.id, version: 1, title: e.title, head: '', reqIds: [], evalItemId: e.evalItemId, content: '', cardIds: [], kpiIds: [], themeIds: [], source: 'human', updatedAt: now(), updatedBy: '사람 입력' }); b.history[e.id] = [{ version: 1, savedAt: now(), savedBy: '사람 입력', head: '', content: '' }]; }
  }
  touch(b); return b.outline;
});
route('GET', '/bids/:bidId/pages', ({ params }) => orderedPages(bidOf(params.bidId)).map((p) => ({ id: p.id, version: p.version, title: p.title, head: p.head, status: pageStatus(p).complete ? 'complete' : 'incomplete', evalItemId: p.evalItemId, updatedAt: p.updatedAt })));
route('GET', '/bids/:bidId/pages/:pageId', ({ params }) => pageOf(bidOf(params.bidId), params.pageId));
function savePage(b: BidDB, p: Page, patch: Partial<Page>, by: string, restoredFrom?: number) {
  Object.assign(p, patch);
  p.version += 1; p.updatedAt = now(); p.updatedBy = by; p.source = 'human';
  (b.history[p.id] ??= []).push({ version: p.version, savedAt: now(), savedBy: by, head: p.head, content: p.content, restoredFrom });
  if (b.decisions.g5.submit || b.decisions.g5.present) if (!b.decisions.recheck.includes('G5')) b.decisions.recheck.push('G5');
}
route('PUT', '/bids/:bidId/pages/:pageId', ({ params, body }) => {
  const b = open(bidOf(params.bidId)); const p = pageOf(b, params.pageId);
  const patch: Partial<Page> = {};
  for (const k of ['head', 'content', 'reqIds', 'cardIds', 'kpiIds', 'themeIds', 'title'] as const) if (body[k] !== undefined) (patch as Record<string, unknown>)[k] = body[k];
  for (const id of patch.cardIds ?? []) { const c = cardsOf().find((x) => x.id === id); if (c && !usableCard(b, c)) throw bad(`사용할 수 없는 카드(${id})입니다`); }
  savePage(b, p, patch, '사람 입력'); touch(b); return p;
});
route('GET', '/bids/:bidId/pages/:pageId/notes', ({ params }) => { const b = bidOf(params.bidId); pageOf(b, params.pageId); return { text: b.notes[params.pageId] ?? '' }; });
route('PUT', '/bids/:bidId/pages/:pageId/notes', ({ params, body }) => { const b = open(bidOf(params.bidId)); pageOf(b, params.pageId); b.notes[params.pageId] = String(body.text ?? ''); touch(b); return { text: b.notes[params.pageId] }; });
route('GET', '/bids/:bidId/pages/:pageId/versions', ({ params }) => { const b = bidOf(params.bidId); pageOf(b, params.pageId); return [...(b.history[params.pageId] ?? [])].reverse(); });
route('POST', '/bids/:bidId/pages/:pageId/restore', ({ params, body }) => {
  const b = open(bidOf(params.bidId)); const p = pageOf(b, params.pageId);
  const v = (b.history[p.id] ?? []).find((x) => x.version === Number(body.version)); if (!v) throw notFound('판');
  savePage(b, p, { head: v.head, content: v.content }, '사람 입력(되돌리기)', v.version); touch(b); return p;
});
route('GET', '/bids/:bidId/crosswalk', ({ params }) => {
  const b = bidOf(params.bidId); const a = need(b.analysis, '분석 결과');
  const pages = orderedPages(b);
  return { crosswalk: buildCrosswalk(a.evalItems, requirementsWithPages(b), pages), themes: trackThemes(pages, b.outline?.entries ?? [], b.themes ?? [], a.evalItems) };
});

// ---------- 9.7 평가·보강·제출 ----------
route('GET', '/bids/:bidId/reviews', ({ params }) => bidOf(params.bidId).rounds.map((r) => ({ round: r.round, createdAt: r.createdAt, violations: r.violations.length, expertChecked: r.expertChecked, source: r.source })));
route('GET', '/bids/:bidId/reviews/:round', ({ params }) => { const r = bidOf(params.bidId).rounds.find((x) => x.round === Number(params.round)); if (!r) throw notFound('회차'); return r; });
route('POST', '/bids/:bidId/reviews/:round/expert-check', ({ params, body }) => {
  const b = open(bidOf(params.bidId)); const r = b.rounds.find((x) => x.round === Number(params.round)); if (!r) throw notFound('회차');
  r.expertChecked = !!body.checked; r.expertNote = String(body.note ?? ''); touch(b); return r;
});
route('GET', '/bids/:bidId/comments', ({ params }) => { if (listGuard()) return []; return bidOf(params.bidId).comments; });
route('PATCH', '/bids/:bidId/comments/:commentId', ({ params, body }) => {
  const b = open(bidOf(params.bidId)); const c = b.comments.find((x) => x.id === params.commentId); if (!c) throw notFound('의견');
  if (body.status !== undefined) {
    if (!['미처리', '채택', '수정', '기각'].includes(body.status)) throw bad('처리 결과가 올바르지 않습니다');
    if (body.status !== '미처리' && !String(body.reason ?? '').trim()) throw bad('처리 이유를 입력하세요', { reason: '이유가 필요합니다' });
    c.status = body.status; c.reason = String(body.reason ?? '');
    if (body.status === '미처리' || body.status === '기각') c.applied = false;
  }
  if (body.applied !== undefined) { if (c.status !== '채택' && c.status !== '수정') throw bad('채택한 의견만 페이지에 반영할 수 있습니다'); c.applied = !!body.applied; }
  touch(b); return c as ReviewComment;
});
route('GET', '/bids/:bidId/rehearsal', ({ params }) => bidOf(params.bidId).rehearsal);
route('PUT', '/bids/:bidId/rehearsal', ({ params, body }) => {
  const b = open(bidOf(params.bidId)); need(b.rehearsal, '리허설 원고');
  const r = body as Rehearsal;
  for (const pr of r.practice) {
    if (pr.registered && !b.comments.some((c) => c.id === `CM-RH-${pr.id}`)) {
      b.comments.push({ id: `CM-RH-${pr.id}`, round: b.rounds.length || 1, source: '리허설', pageId: pr.pageId, severity: '중간', problem: `리허설에서 막힌 곳: ${pr.note}`, direction: '본문을 보강하거나 원고를 고친다', status: '미처리', reason: '', applied: false });
    }
  }
  b.rehearsal = { ...r, source: 'human' }; touch(b); return b.rehearsal;
});
route('GET', '/bids/:bidId/exit-criteria', ({ params }) => exitCriteriaFor(bidOf(params.bidId)));

const NEEDS_FIELDS = (r: DecisionRequest) => { const f: Record<string, string> = {}; if (!r.decider?.trim()) f.decider = '결정자를 입력하세요'; if (!r.reason?.trim()) f.reason = '이유를 입력하세요'; return f; };
route('GET', '/bids/:bidId/decisions', ({ params }) => bidOf(params.bidId).decisions);
route('POST', '/bids/:bidId/decisions', ({ params, body }) => {
  const b = open(bidOf(params.bidId)); const r = body as DecisionRequest;
  if (!['G1', 'G2', 'G3', 'G4', 'G5'].includes(r.kind)) throw bad('결정 종류가 올바르지 않습니다');
  const f = NEEDS_FIELDS(r); if (Object.keys(f).length) throw bad('결정자와 이유는 필수입니다', f);
  if (r.kind === 'G4' && r.result === '승인' && !r.costConfirmed) throw bad('「실제 원가·투입 확약 확인」 체크 없이 G4를 승인할 수 없습니다', { costConfirmed: '확인이 필요합니다' });
  if (r.kind === 'G5') {
    if (!r.sub) throw bad('G5는 제출·발표 승인을 따로 받습니다', { sub: '제출 또는 발표를 고르세요' });
    if (r.result === '승인' && r.sub === '제출' && b.decisions.current.G1 && b.decisions.current.G1.result !== '승인') throw bad('G1이 승인되지 않아 제출 승인을 할 수 없습니다');
    if (r.result === '승인') { const ec = exitCriteriaFor(b); if (!ec.allPassed) throw bad('반복 종료 기준 5개를 모두 통과해야 G5를 승인할 수 있습니다'); }
  }
  const ver = `판 ${Object.values(b.history).reduce((n, h) => n + h.length, 0)}`;
  const dec = { id: nextId('DEC'), kind: r.kind, sub: r.sub, result: r.result, decider: r.decider.trim(), reason: r.reason.trim(), content: r.content, targetVersion: ver, decidedAt: now() };
  b.decisions.history.push(dec);
  if (r.kind === 'G5') { if (r.sub === '제출') b.decisions.g5.submit = dec; else b.decisions.g5.present = dec; b.decisions.current.G5 = dec; }
  else b.decisions.current[r.kind as DecisionKind] = dec;
  if (r.kind === 'G5') { if (b.decisions.g5.submit && b.decisions.g5.present) b.decisions.recheck = b.decisions.recheck.filter((k) => k !== 'G5'); }
  else b.decisions.recheck = b.decisions.recheck.filter((k) => k !== r.kind);
  if (r.kind === 'G2' && r.content) {
    try {
      const m = JSON.parse(r.content) as { adopt: string[]; exclude: string[]; hold: string[] };
      b.decisions.excludedCardIds = [...new Set([...b.decisions.excludedCardIds.filter((x) => !m.adopt.includes(x) && !m.hold.includes(x)), ...m.exclude])];
      b.decisions.heldCardIds = m.hold;
      b.matrix?.forEach((c) => { c.cardIds = c.cardIds.filter((x) => !b.decisions.excludedCardIds.includes(x)); });
      b.themes?.forEach((t) => { t.cardIds = t.cardIds.filter((x) => !b.decisions.excludedCardIds.includes(x)); });
    } catch { /* 일괄 처리 정보 없음 */ }
  }
  touch(b); return b.decisions;
});

function exportName(b: BidDB, kind: ExportFile['kind'], review: boolean) {
  const ext = { pptx: 'pptx', docx: 'docx', crosswalk: 'xlsx', script: 'docx' }[kind];
  const label = { pptx: '제안서', docx: '제안서', crosswalk: '조견표', script: '발표원고' }[kind];
  return `${b.bid.name.slice(0, 20)}_${label}${review ? '_검토용' : ''}.${ext}`;
}
route('GET', '/bids/:bidId/exports', ({ params }) => {
  const b = bidOf(params.bidId);
  return b.exports.map((e) => ({ ...e, stale: Object.entries(e.basedOnVersions).some(([id, v]) => (b.pages.find((p) => p.id === id)?.version ?? v) > v) })).reverse();
});
route('POST', '/bids/:bidId/exports', ({ params, body }) => {
  const b = open(bidOf(params.bidId));
  if (!['pptx', 'docx', 'crosswalk', 'script'].includes(body.kind)) throw bad('출력 형식이 올바르지 않습니다');
  if (!b.pages.length) throw new HttpError(409, 'NOT_READY', '초안이 없습니다');
  const g5 = b.decisions.g5.submit?.result === '승인' && b.decisions.g5.present?.result === '승인' && !b.decisions.recheck.includes('G5');
  const review = !g5;
  const vers = Object.fromEntries(b.pages.map((p) => [p.id, p.version]));
  const f: ExportFile = { id: nextId('EXP'), kind: body.kind, fileName: exportName(b, body.kind, review), createdAt: now(), basedOn: `판 합계 ${Object.values(vers).reduce((a, c) => a + c, 0)}`, review, basedOnVersions: vers };
  b.exports.push(f); touch(b); return f;
});
route('GET', '/bids/:bidId/exports/:fileId', ({ params }) => { const f = bidOf(params.bidId).exports.find((x) => x.id === params.fileId); if (!f) throw notFound('출력물'); return { ...f, note: '목업 더미 파일입니다. 실제 출력은 Phase B에서 만들어집니다' }; });
route('POST', '/bids/:bidId/result', ({ params, body }) => {
  const b = open(bidOf(params.bidId)); const r = body as BidResult;
  const f: Record<string, string> = {};
  if (!['수주', '실주', '미정'].includes(r.outcome)) f.outcome = '결과를 고르세요';
  if (r.outcome !== '미정') { if (r.score === undefined || Number.isNaN(r.score)) f.score = '기술평가 점수를 입력하세요'; if (!String(r.feedback ?? '').trim()) f.feedback = '심사의견을 입력하세요'; }
  if (Object.keys(f).length) throw bad('결과·점수·심사의견을 입력하세요', f);
  b.result = { ...r, newCards: r.newCards ?? [] };
  if (r.outcome !== '미정') b.bid.closed = true;
  touch(b); return { result: b.result, closed: !!b.bid.closed };
});
route('GET', '/bids/:bidId/result', ({ params }) => bidOf(params.bidId).result);
route('POST', '/bids/:bidId/result/cards', ({ params, body }) => {
  const b = bidOf(params.bidId); const d = getDB();
  const text = String(body.claim ?? '').trim(); if (!text) throw bad('카드로 등록할 내용을 입력하세요');
  const n = d.cards.filter((c) => c.id.startsWith('CARD-RES-')).length + 1;
  const c: CapabilityCard = { id: `CARD-RES-${String(n).padStart(3, '0')}`, type: '성과', areaId: 'AR-6', claim: text, entity: 'JM', asOf: new Date().toISOString().slice(0, 7), evidenceLoc: `${b.bid.name} 결과 학습`, status: 'unconfirmed', usage: '일반 경험', externalAiAllowed: true, source: 'human', updatedAt: now(), updatedBy: '사람 입력' };
  d.cards.push(c); if (b.result) b.result.newCards.push(c.id); save(); return c;
});
route('GET', '/bids/:bidId/lever', ({ params }) => leverRanking(need(bidOf(params.bidId).analysis, '분석 결과').evalItems));
route('GET', '/bids/:bidId/page-count', ({ params }) => { const b = bidOf(params.bidId); return countPages(need(b.outline, '목차'), b.bid.settings.bodyPageLimit, b.bid.settings.excludePenalty); });

// ---------- 9.8 시스템 ----------
route('GET', '/health', () => ({ ok: true, mode: 'mock', ai: 'mock-adapter', extractor: 'mock' }));
route('GET', '/settings', (): AppSettings => ({ mode: 'mock', aiAdapter: '목업(픽스처)', bodyPageLimit: 40, version: 'F-0.1' }));

void nextAction;
