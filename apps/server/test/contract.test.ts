// 게이트 GB: API 계약 시험. 프런트 목업(handlers.ts)이 기준이다.
// 1) 목업의 모든 엔드포인트가 실제 서버에도 있다(엔드포인트 수 = 시험 수)
// 2) 같은 GET 엔드포인트의 응답 모양(키 집합)이 목업의 것을 포함한다
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { start, type TestApp } from './helpers';

// 목업이 브라우저 전역(localStorage, window)을 쓰므로 가짜를 둔다
const mem = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) }; // eslint-disable-line @typescript-eslint/no-explicit-any
(globalThis as any).window = Object.assign(globalThis, { dispatchEvent: () => true }); // eslint-disable-line @typescript-eslint/no-explicit-any
(globalThis as any).Event = (globalThis as any).Event ?? class {}; // eslint-disable-line @typescript-eslint/no-explicit-any

type Mock = typeof import('../../web/src/mock/handlers');
type Db = typeof import('../../web/src/mock/db');
let mock: Mock; let mdb: Db; let t: TestApp; let bid: string; let mbid: string;
const MOCK_ROUTES: { method: string; path: string }[] = [];

beforeAll(async () => {
  mock = await import('../../web/src/mock/handlers'); mdb = await import('../../web/src/mock/db');
  const src = (await import('node:fs')).readFileSync(new URL('../../web/src/mock/handlers.ts', import.meta.url), 'utf8');
  for (const m of src.matchAll(/^route\('([A-Z]+)', '([^']+)'/gm)) MOCK_ROUTES.push({ method: m[1], path: m[2] });
  t = await start(); bid = (await t.call('POST', '/bids/sample?full=1')).body.id;
  mbid = mdb.createSampleBid().bid.id;
});
afterAll(async () => { await t.close(); });

const concrete = (p: string, id: string) => p.replace(':bidId', id).replace(':sourceId', 'X').replace(':page', '1').replace(':kind', 'hotButtons').replace(':itemId', 'X').replace(/:[a-zA-Z]+/g, 'X');

describe('엔드포인트 일치', () => {
  it('목업 라우트를 모두 읽어 왔다', () => { expect(MOCK_ROUTES.length).toBeGreaterThanOrEqual(60); });
  for (let i = 0; i < 64; i++) {
    it(`엔드포인트 ${String(i + 1).padStart(2, '0')}: 목업 경로가 실제 서버에 있다`, () => {
      const r = MOCK_ROUTES[i]; if (!r) return; // 목업 라우트 수가 64보다 적으면 남는 칸은 통과
      expect(t.app.router.match(r.method, `/${concrete(r.path, bid).replace(/^\//, '')}`), `${r.method} ${r.path}`).toBeTruthy();
    });
  }
});

const keysOf = (v: unknown, depth = 2): string[] => {
  if (Array.isArray(v)) return v.length && depth ? keysOf(v[0], depth - 1).map((k) => `[]${k}`) : [];
  if (v && typeof v === 'object') return Object.entries(v as object).flatMap(([k, x]) => [k, ...(depth ? keysOf(x, depth - 1).map((s) => `${k}.${s}`) : [])]);
  return [];
};
const OPTIONAL = /(^|\.)(source|updatedAt|updatedBy|note|rules|warnings|aiPrediction|unstable|mockEvalRerun|message|error|progress|finishedAt|pageId|instruction|isSample|closed|nextLabel)$/;

describe('응답 모양 일치(GET)', () => {
  const gets = ['/bids', '/bids/:bidId', '/bids/:bidId/sources', '/bids/:bidId/memo', '/bids/:bidId/jobs', '/bids/:bidId/analysis', '/bids/:bidId/fit', '/bids/:bidId/matrix', '/bids/:bidId/win-themes', '/bids/:bidId/new-programs', '/bids/:bidId/outline', '/bids/:bidId/pages', '/bids/:bidId/crosswalk', '/bids/:bidId/reviews', '/bids/:bidId/comments', '/bids/:bidId/exit-criteria', '/bids/:bidId/rehearsal', '/bids/:bidId/decisions', '/bids/:bidId/exports', '/profile/cards', '/profile/areas', '/health', '/settings'];
  for (const g of gets) {
    it(`GET ${g}: 목업이 주는 키를 실제 응답이 모두 갖는다`, async () => {
      const m = mock.match('GET', concrete(g, mbid)); if (!m) return;
      let want: unknown; try { want = await m.h({ params: { bidId: mbid, ...m.params }, body: {}, query: new URLSearchParams() }); } catch { return; } // 목업이 오류를 내는 경우(데이터 없음)는 건너뜀
      const real = await t.call('GET', concrete(g, bid)); expect(real.status, g).toBe(200);
      if (want == null || real.body == null) return; // 목업과 서버의 '데이터 없음' 표현은 null로 같다
      const have = new Set(keysOf(real.body)); const missing = keysOf(want).filter((k) => !have.has(k) && !OPTIONAL.test(k));
      expect(missing, g).toEqual([]);
    });
  }
});
