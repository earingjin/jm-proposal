// PRD 9장 API. 경로와 응답 형식은 프론트엔드 목업과 같다.
import fs from 'node:fs';
import path from 'node:path';
import * as fx from '@jm/fixtures';
import { countPages, leverRanking } from '@jm/shared';
import type { JobRequest, AppSettings } from '@jm/shared';
import { type Router, HttpError, bad, check, conflict, notFound } from './http';
import { type BidDB, type Store, clone, now } from './store';
import { JobRunner, isJobKind, prereq } from './jobs';
import { overviewOf, requirementsWithPages, settingsOf } from './logic';
import { ingestSource } from './sources';
import { toolStatus } from './extract';
import { fixtureAdapter } from './ai/fixture';
import { registerProfileRoutes } from './routes-profile';
import { registerStrategyRoutes } from './routes-strategy';
import { registerDraftRoutes } from './routes-draft';
import { registerReviewRoutes } from './routes-review';

export interface RouteEnv {
  r: Router; s: Store; runner: JobRunner;
  bidOf: (id: string) => BidDB; open: (b: BidDB) => BidDB; touch: (b: BidDB) => void;
  pageOf: (b: BidDB, id: string) => BidDB['pages'][number]; need: <T>(x: T | null | undefined, what: string) => T;
}

export function registerRoutes(r: Router, s: Store, runner: JobRunner) {
  const bidOf = (id: string): BidDB => { const b = s.get(id); if (!b) throw notFound('입찰'); return b; };
  const open = (b: BidDB) => { if (b.bid.closed) throw new HttpError(423, 'LOCKED', '종료된 입찰은 편집할 수 없습니다'); return b; };
  const touch = (b: BidDB) => { b.bid.updatedAt = now(); s.persist(b); };
  const pageOf = (b: BidDB, id: string) => { const p = b.pages.find((x) => x.id === id); if (!p) throw notFound('페이지'); return p; };
  const need = <T,>(x: T | null | undefined, what: string): T => { if (x == null) throw conflict('NOT_READY', `${what}이(가) 아직 없습니다. 먼저 해당 작업을 실행하세요`); return x; };
  const env: RouteEnv = { r, s, runner, bidOf, open, touch, pageOf, need };

  // ---------- 9.1 입찰·자료 ----------
  r.get('/bids', () => [...s.bids.values()].sort((a, b) => (b.bid.updatedAt ?? '').localeCompare(a.bid.updatedAt ?? '')).map((b) => ({ ...b.bid, nextLabel: overviewOf(s, b).next.label })));
  r.post('/bids', ({ body }) => {
    const f: Record<string, string> = {};
    if (!String(body?.name ?? '').trim()) f.name = '입찰 이름을 입력하세요';
    if (!String(body?.deadline ?? '').trim()) f.deadline = '마감일을 입력하세요';
    if (Object.keys(f).length) throw bad('입력값을 확인하세요', f);
    if (typeof body?.rfpYear === 'string') body.rfpYear = body.rfpYear.trim() === '' ? undefined : Number(body.rfpYear); // 화면은 문자열로 보낸다
    if (body?.rfpYear !== undefined && !Number.isFinite(body.rfpYear)) throw bad('입력값을 확인하세요', { rfpYear: '연도는 숫자로 입력하세요' });
    check(body, { name: 'string', deadline: 'string', client: 'string?', rfpYear: 'number?', announceDate: 'string?' });
    return s.createBid({ name: body.name, client: body.client, rfpYear: body.rfpYear ? Number(body.rfpYear) : undefined, deadline: body.deadline, announceDate: body.announceDate }).bid;
  });
  r.post('/bids/sample', async ({ query }) => {
    let name = fx.bidBase.name;
    for (let i = 2; [...s.bids.values()].some((x) => x.dir.toLowerCase() === name.toLowerCase()); i++) name = `${fx.bidBase.name} (${i})`;
    const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
    const b = s.createBid({ name, client: fx.bidBase.client, rfpYear: fx.bidBase.rfpYear, deadline: day(14), announceDate: day(21), isSample: true });
    // 실제 RFP가 저장소 옆 ref1/에 있으면 그것을 등록해 진짜 추출을 보여 주고, 없으면 예시 항목만 둔다
    const ref = path.resolve(s.root, '..', '..', 'ref1');
    let loaded = false;
    for (const sample of fx.sampleSources) {
      const f = path.join(ref, sample.fileName);
      if (fs.existsSync(f)) { await ingestSource(s, b, sample.fileName, fs.readFileSync(f), sample.kind, sample.edition); loaded = true; }
    }
    if (!loaded) b.sources = clone(fx.sampleSources).map((x) => ({ ...x, id: s.nextId('SRC'), note: `${x.note ?? ''} (예시 항목: 원본 파일 없음)`.trim() }));
    if (query.get('full') === '1') { // 모든 단계를 내장 예시로 채운다(시연·시험용)
      const tmp = new JobRunner(s, { adapter: fixtureAdapter });
      for (const k of ['analyze', 'fit', 'strategy', 'outline', 'draft', 'review', 'rehearsal'] as const) { tmp.request(b, k); await tmp.idle(b.bid.id); }
    }
    s.persist(b); return b.bid;
  });
  r.get('/bids/:bidId', ({ params }) => { const b = bidOf(params.bidId); const o = overviewOf(s, b); s.persist(b); return o; });
  r.patch('/bids/:bidId', ({ params, body }) => {
    const b = open(bidOf(params.bidId));
    for (const k of ['client', 'deadline', 'announceDate'] as const) if (body[k] !== undefined) (b.bid as unknown as Record<string, unknown>)[k] = body[k];
    if (!b.bid.deadline) throw bad('마감일은 비울 수 없습니다');
    touch(b); return b.bid;
  });
  r.get('/bids/:bidId/sources', ({ params }) => bidOf(params.bidId).sources);
  r.post('/bids/:bidId/sources', async ({ params, form }) => {
    const b = open(bidOf(params.bidId));
    const file = form?.get('file');
    if (!file || typeof file === 'string') throw bad('파일이 없습니다', { file: '파일을 선택하세요' });
    const buf = Buffer.from(await (file as File).arrayBuffer());
    return (await ingestSource(s, b, (file as File).name, buf, String(form?.get('kind') ?? 'RFP'), form?.get('edition') ? String(form.get('edition')) : undefined)).src;
  });
  r.get('/bids/:bidId/sources/:sourceId/pages/:page', ({ params }) => {
    const b = bidOf(params.bidId); const src = b.sources.find((x) => x.id === params.sourceId); if (!src) throw notFound('자료');
    const page = Number(params.page); if (!Number.isInteger(page) || page < 1) throw bad('쪽 번호가 올바르지 않습니다');
    try {
      const cache = s.bidPath(b, 'source', '.extract'); const map = JSON.parse(fs.readFileSync(path.join(cache, 'by-name.json'), 'utf8')) as Record<string, string>;
      const ex = JSON.parse(fs.readFileSync(path.join(cache, `${map[src.fileName]}.json`), 'utf8')) as { pages: { pdfPage: number; printed: number[]; text: string; status: string }[] };
      const p = ex.pages.find((x) => x.pdfPage === page); if (!p) throw notFound('쪽');
      return { page, printed: p.printed, status: p.status === 'missing' ? '미추출' : '추출', text: p.status === 'missing' && !p.text ? '(미추출 쪽입니다)' : p.text };
    } catch (e) { if (e instanceof HttpError) throw e; return { page, printed: [], status: '미추출', text: '(이 쪽의 추출 텍스트가 없습니다)' }; }
  });
  r.get('/bids/:bidId/memo', ({ params }) => bidOf(params.bidId).memo);
  r.put('/bids/:bidId/memo', ({ params, body }) => { check(body, { text: 'string?' }); const b = open(bidOf(params.bidId)); b.memo = { text: String(body.text ?? ''), updatedAt: now() }; touch(b); return b.memo; });
  r.post('/bids/:bidId/needs', ({ params, body }) => { const b = open(bidOf(params.bidId)); const t = String(body.text ?? '').trim(); if (t && !b.needs.includes(t)) b.needs.push(t); touch(b); return b.needs; });

  // ---------- 9.2 작업 ----------
  r.post('/bids/:bidId/jobs', ({ params, body }) => {
    check(body, { kind: 'string', pageId: 'string?', instruction: 'string?' });
    if (!isJobKind(body.kind)) throw bad('작업 종류가 올바르지 않습니다', { kind: 'analyze, fit, strategy, outline, draft, rewrite, review, rehearsal, profile-extract 중 하나' });
    const b = open(bidOf(params.bidId)); const q = body as JobRequest;
    if (q.kind === 'rewrite' && !q.pageId) throw bad('rewrite에는 pageId가 필요합니다', { pageId: '필수 항목입니다' });
    const why = prereq(b, q.kind); if (why) throw conflict('PREREQ', why);
    if (q.kind === 'rewrite') env.pageOf(b, q.pageId!);
    const repeat = (body as { repeat?: string }).repeat;
    return runner.request(b, q.kind, { ...(q.pageId ? { pageId: q.pageId } : {}), ...(q.instruction ? { instruction: q.instruction } : {}), ...(repeat ? { repeat: String(repeat) } : {}) });
  });
  r.get('/bids/:bidId/jobs', ({ params }) => [...bidOf(params.bidId).jobs].reverse());
  r.get('/jobs/:jobId', ({ params }) => { const f = runner.find(params.jobId); if (!f) throw notFound('작업'); return f.job; });
  r.post('/jobs/:jobId/cancel', ({ params }) => { const j = runner.cancel(params.jobId); if (!j) throw notFound('작업'); return j; });

  // ---------- 9.3 분석 ----------
  r.get('/bids/:bidId/analysis', ({ params }) => { const b = bidOf(params.bidId); return b.analysis ? { ...b.analysis, requirements: requirementsWithPages(b) } : null; });
  r.get('/bids/:bidId/analysis/changes', ({ params }) => bidOf(params.bidId).changes);
  r.patch('/bids/:bidId/analysis/:kind/:itemId', ({ params, body }) => {
    const b = open(bidOf(params.bidId)); const a = need(b.analysis, '분석 결과'); const { kind, itemId } = params;
    if (kind === 'purpose') { Object.assign(a.purpose, body, { source: 'human' }); touch(b); return a.purpose; }
    if (!['hotButtons', 'checklists', 'requirements', 'evalItems', 'kpis'].includes(kind)) throw bad(`알 수 없는 종류: ${kind}`);
    const list = (a as unknown as Record<string, { id: string; source: string }[]>)[kind]; const it = list.find((x) => x.id === itemId); if (!it) throw notFound('항목');
    const { id: _id, ...patch } = body; void _id;
    Object.assign(it, patch, { source: kind === 'checklists' && Object.keys(body).every((k) => k === 'state') ? it.source : 'human', updatedAt: now(), updatedBy: '사람 입력' });
    a.diffs = (a.diffs ?? []).filter((x) => !(x.kind === kind && x.itemId === itemId));
    touch(b); return it;
  });
  r.get('/bids/:bidId/lever', ({ params }) => leverRanking(need(bidOf(params.bidId).analysis, '분석 결과').evalItems));
  r.get('/bids/:bidId/page-count', ({ params }) => { const b = bidOf(params.bidId); return countPages(need(b.outline, '목차'), settingsOf(b).bodyPageLimit, settingsOf(b).excludePenalty); });

  registerProfileRoutes(env);
  registerStrategyRoutes(env);
  registerDraftRoutes(env);
  registerReviewRoutes(env);

  // ---------- 9.8 시스템 ----------
  r.get('/health', async () => ({ ok: true, mode: 'real', ai: runner.adapter.name, extractor: (await toolStatus()).pdftotext === 'ok' ? 'pdftotext' : 'missing' }));
  r.get('/settings', (): AppSettings => ({ mode: 'real', aiAdapter: runner.adapter.name === 'claude-code' ? 'Claude Code(헤드리스)' : runner.adapter.name === 'fixture' ? '내장 예시(픽스처)' : runner.adapter.name, bodyPageLimit: fx.settings.bodyPageLimit, version: 'B-0.1' }));
}
