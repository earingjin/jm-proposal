// 9.6 작성 (BE-08, BE-09)
import { buildCrosswalk, pageStatus, trackThemes } from '@jm/shared';
import type { Outline, Page } from '@jm/shared';
import { type BidDB, now } from './store';
import { bad, check, conflict, notFound } from './http';
import { orderedPages, requirementsWithPages, usableCard } from './logic';
import type { RouteEnv } from './routes';

export function registerDraftRoutes({ r, s, bidOf, open, touch, pageOf, need }: RouteEnv) {
  r.get('/bids/:bidId/outline', ({ params }) => bidOf(params.bidId).outline);
  r.put('/bids/:bidId/outline', ({ params, body }) => {
    const b = open(bidOf(params.bidId)); need(b.outline, '목차');
    check(body, { entries: 'array' });
    const o = body as Outline;
    if (!o.entries.some((e) => e.kind === 'crosswalk')) throw bad('조견표 페이지는 지울 수 없습니다');
    if (o.entries.findIndex((e) => e.kind === 'crosswalk') > 3) throw bad('조견표는 첫 장 근처에 있어야 합니다');
    if (o.entries.some((e) => !Number.isFinite(e.pages) || e.pages < 0)) throw bad('쪽수는 0 이상의 숫자여야 합니다');
    b.outline = { entries: o.entries, source: 'human' };
    const ids = new Set(o.entries.filter((e) => e.kind === 'body').map((e) => e.id));
    b.pages = b.pages.filter((p) => ids.has(p.id));
    for (const e of o.entries) {
      if (e.kind !== 'body') continue; const p = b.pages.find((x) => x.id === e.id);
      if (p) { p.title = e.title; p.evalItemId = e.evalItemId; }
      else { b.pages.push({ id: e.id, version: 1, title: e.title, head: '', reqIds: [], evalItemId: e.evalItemId, content: '', cardIds: [], kpiIds: [], themeIds: [], source: 'human', updatedAt: now(), updatedBy: '사람 입력' }); }
    }
    if ((b.decisions.g5.submit || b.decisions.g5.present) && !b.decisions.recheck.includes('G5')) b.decisions.recheck.push('G5');
    touch(b); return b.outline;
  });
  r.get('/bids/:bidId/pages', ({ params }) => orderedPages(bidOf(params.bidId)).map((p) => ({ id: p.id, version: p.version, title: p.title, head: p.head, status: pageStatus(p).complete ? 'complete' : 'incomplete', evalItemId: p.evalItemId, updatedAt: p.updatedAt })));
  r.get('/bids/:bidId/pages/:pageId', ({ params }) => pageOf(bidOf(params.bidId), params.pageId));
  const savePage = (b: BidDB, p: Page, patch: Partial<Page>, by: string, restoredFrom?: number) => {
    Object.assign(p, patch); p.version += 1; p.updatedAt = now(); p.updatedBy = by; p.source = 'human';
    (b.history[p.id] ??= []).push({ version: p.version, savedAt: now(), savedBy: by, head: p.head, content: p.content, restoredFrom });
    if ((b.decisions.g5.submit || b.decisions.g5.present) && !b.decisions.recheck.includes('G5')) b.decisions.recheck.push('G5');
  };
  r.put('/bids/:bidId/pages/:pageId', ({ params, body }) => {
    const b = open(bidOf(params.bidId)); const p = pageOf(b, params.pageId);
    check(body, { head: 'string?', content: 'string?', reqIds: 'array?', cardIds: 'array?', kpiIds: 'array?', themeIds: 'array?', title: 'string?', baseVersion: 'number?' });
    if (body.baseVersion !== undefined && body.baseVersion !== p.version) throw conflict('STALE', `다른 곳에서 이미 판 ${p.version}으로 저장되었습니다. 새로 불러온 뒤 다시 저장하세요`);
    const patch: Partial<Page> = {};
    for (const k of ['head', 'content', 'reqIds', 'cardIds', 'kpiIds', 'themeIds', 'title'] as const) if (body[k] !== undefined) (patch as Record<string, unknown>)[k] = body[k];
    for (const id of patch.cardIds ?? []) { const c = s.cards.find((x) => x.id === id); if (c && !usableCard(b, c)) throw bad(`사용할 수 없는 카드(${id})입니다`); }
    savePage(b, p, patch, '사람 입력'); touch(b); return p;
  });
  r.get('/bids/:bidId/pages/:pageId/notes', ({ params }) => { const b = bidOf(params.bidId); pageOf(b, params.pageId); return { text: b.notes[params.pageId] ?? '' }; });
  r.put('/bids/:bidId/pages/:pageId/notes', ({ params, body }) => { const b = open(bidOf(params.bidId)); pageOf(b, params.pageId); b.notes[params.pageId] = String(body.text ?? ''); touch(b); return { text: b.notes[params.pageId] }; });
  r.get('/bids/:bidId/pages/:pageId/versions', ({ params }) => { const b = bidOf(params.bidId); pageOf(b, params.pageId); return [...(b.history[params.pageId] ?? [])].reverse(); });
  r.post('/bids/:bidId/pages/:pageId/restore', ({ params, body }) => {
    check(body, { version: 'number' });
    const b = open(bidOf(params.bidId)); const p = pageOf(b, params.pageId);
    const v = (b.history[p.id] ?? []).find((x) => x.version === Number(body.version)); if (!v) throw notFound('판');
    savePage(b, p, { head: v.head, content: v.content }, '사람 입력(되돌리기)', v.version); touch(b); return p; // 이력을 지우지 않고 새 판을 만든다
  });
  r.get('/bids/:bidId/crosswalk', ({ params }) => {
    const b = bidOf(params.bidId); const a = need(b.analysis, '분석 결과'); const pages = orderedPages(b);
    return { crosswalk: buildCrosswalk(a.evalItems, requirementsWithPages(b), pages), themes: trackThemes(pages, b.outline?.entries ?? [], b.themes ?? [], a.evalItems) };
  });
}
