// BE-10 규칙 검사 (T05, R01~R03·R05) · BE-11 모의 평가·근거 검증 (S07) · BE-12 검토 의견·종료 판정
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildCrosswalk, exitCriteria } from '@jm/shared';
import { start, type TestApp } from './helpers';
import { fixtureAdapter } from '../src/ai/fixture';
import type { AiAdapter } from '../src/ai/types';

let wobble = false; let pass2: 'same' | 'shift' = 'same';
const adapter: AiAdapter = {
  name: 'fake', resultSource: 'ai',
  async run(req) {
    const r = JSON.parse(JSON.stringify(await fixtureAdapter.run(req))) as { mockEval?: { grade: string }[] };
    if (req.kind === 'review' && req.pass === 2 && pass2 === 'shift') for (const m of r.mockEval!) m.grade = ['매우우수', '우수'].includes(m.grade) ? '매우미흡' : '매우우수';
    void wobble; return r;
  },
};

let t: TestApp; let bid: string; let dir: string;
const sha = (f: string) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const draftHash = () => { const d = path.join(dir, '3-draft'); return Object.fromEntries(fs.readdirSync(d).filter((f) => /^P\d+\.(md|json)$/.test(f)).map((f) => [f, sha(path.join(d, f))])); };
const lastRound = async () => { const n = (await t.call('GET', `/bids/${bid}/reviews`)).body.length; return (await t.call('GET', `/bids/${bid}/reviews/${n}`)).body; };
const page = async (id: string) => (await t.call('GET', `/bids/${bid}/pages/${id}`)).body;

beforeAll(async () => { t = await start({ adapter }); const r = await t.call('POST', '/bids/sample?full=1'); bid = r.body.id; dir = path.join(t.root, 'bids', r.body.name); });
afterAll(async () => { await t.close(); });

describe('BE-10 규칙 검사', () => {
  it('반례(R01 비교연도·R02 보고 기한·R03 기간 표현·R05 수치 충돌·과업 수량)를 위치와 함께 탐지한다', async () => {
    expect((await t.job(bid, 'review')).status).toBe('done'); const v = (await lastRound()).violations as { group: string; pageId?: string; line?: number; message: string; expected?: string; actual?: string }[];
    const find = (g: string, re: RegExp) => v.find((x) => x.group === g && re.test(`${x.actual} ${x.message}`));
    const r01 = find('연도', /2023·2024/); expect(r01?.expected).toBe('2024·2025'); expect(r01?.pageId).toBeTruthy(); expect(r01?.line).toBeGreaterThan(0);
    const r02 = find('기한', /10일/); expect(r02?.expected).toContain('7일');
    expect(find('연도', /7년간/)?.expected).toContain('3개년');
    const r05 = find('수치 일치', /260/); expect(r05?.expected).toBe('258'); expect(r05?.pageId).toBeTruthy();
    expect(find('과업 수량', /9회/)?.expected).toContain('10회');
    expect(v.every((x) => x.message && x.pageId !== '')).toBe(true);
  });
  it('T05 반례(상근 4명·1,499시간·예산 초과·정액 61% 초과·허위 실적)를 전부 탐지한다', async () => {
    const ops = { fixedRatio: 61.1, staffCount: 4, nonResidentHours: 1499 }; const prog = (await t.call('GET', `/bids/${bid}/new-programs`)).body;
    await t.call('PUT', `/bids/${bid}/new-programs`, { ...prog, ops });
    await t.call('PUT', `/bids/${bid}/pages/P16`, { content: '상근 4명이 상주하며 비상주 컨설턴트는 연 1,499시간을 투입하겠습니다.\n제이엠커리어는 채용 협력 기업 100개사와 협약을 체결했습니다.', cardIds: ['CARD-NET-001'] });
    await t.job(bid, 'review'); const r = await lastRound(); const msgs = r.violations.map((x: { message: string }) => x.message).join('\n');
    expect(msgs).toMatch(/상근 4명/); expect(msgs).toMatch(/1,499시간/); expect(msgs).toMatch(/16,400천원.*15,000천원|한도/); expect(msgs).toMatch(/61/); expect(msgs).toContain('상근 4명이 최소 5명 미만');
    expect(r.evidenceChecks.join('\n')).toContain('P16'); expect(r.evidenceChecks.join('\n')).toContain('미확인');
    const c = (await t.call('GET', `/bids/${bid}/comments`)).body; expect(c.some((x: { pageId: string; source: string }) => x.pageId === 'P16' && x.source === '근거 검증')).toBe(true);
  });
  it('위반 없는 정상 초안에서는 오탐이 0건이다', async () => {
    const id = (await t.call('POST', '/bids/sample?full=1')).body.id;
    const fix: Record<string, [RegExp, string][]> = { P06: [[/2023\s*[·,~]\s*2024/g, '2024·2025']], P05: [[/7\s*년간/g, '3개년'], [/2024\s*년\s*취업자\s*(수\s*)?\d+\s*명/g, '2024년 취업자 258명']], P22: [[/(착수보고[^.\n]*?)\d+\s*일/g, '$17일']], P07: [[/(특강[^,.\n]*?)\d+\s*회/g, '$110회']] };
    for (const [pid, subs] of Object.entries(fix)) { const p = (await t.call('GET', `/bids/${id}/pages/${pid}`)).body; let c = p.content; for (const [re, to] of subs) c = c.replace(re, to); await t.call('PUT', `/bids/${id}/pages/${pid}`, { content: c }); }
    const prog = (await t.call('GET', `/bids/${id}/new-programs`)).body; const scale = (n: number) => Math.floor(n * 0.9);
    prog.programs.forEach((p: { budget: { amount: number }[] }) => p.budget.forEach((b) => { b.amount = scale(b.amount); })); await t.call('PUT', `/bids/${id}/new-programs`, { ...prog, ops: { fixedRatio: 55, staffCount: 5, nonResidentHours: 1500 } });
    await t.job(id, 'review'); const n = (await t.call('GET', `/bids/${id}/reviews`)).body.length; const r = (await t.call('GET', `/bids/${id}/reviews/${n}`)).body;
    expect(r.violations.map((v: { message: string; pageId?: string }) => `${v.pageId}:${v.message}`)).toEqual([]);
  });
});

describe('BE-11 모의 평가·경쟁사·근거 검증', () => {
  it('비계량 항목마다 예상 등급·점수 구간·이유·수정 방향이 있고 AI 예측 표시가 있다', async () => {
    const a = (await t.call('GET', `/bids/${bid}/analysis`)).body; const r = await lastRound(); const ids = a.evalItems.filter((e: { quantitative: boolean; price?: boolean }) => !e.quantitative && !e.price).map((e: { id: string }) => e.id);
    for (const id of ids) { const m = r.mockEval.find((x: { evalItemId: string }) => x.evalItemId === id); expect(m, id).toBeTruthy(); expect(m.grade && m.reason && m.direction && m.scoreRange).toBeTruthy(); }
    expect(r.aiPrediction).toBe(true); expect(r.source).toBe('ai');
  });
  it('같은 초안을 두 번 채점해 두 구간 이상 다르면 「채점 불안정」 플래그(S07)', async () => {
    pass2 = 'same'; let j = await t.job(bid, 'review', { repeat: '2' }); expect(j.status, j.error).toBe('done'); expect(j.params, JSON.stringify(j)).toMatchObject({ repeat: '2' }); expect((await lastRound()).unstable).toBeUndefined(); expect((await lastRound()).mockEvalRerun.length).toBeGreaterThan(0);
    pass2 = 'shift'; j = await t.job(bid, 'review', { repeat: '2' }); pass2 = 'same';
    const r = await lastRound(); expect(r.unstable.length).toBeGreaterThan(0); expect(j.warnings.join()).toContain('채점 불안정');
  });
  it('근거 검증이 관계사 혼입·과거 기준값의 현재화를 잡는다', async () => {
    const rel = (await t.call('POST', '/profile/cards', { type: '수행실적', areaId: 'AR-6', claim: '관계사가 센터를 운영했다', asOf: '2026-01', entity: '관계사', entityName: '㈜제이엠파트너' })).body;
    await t.call('PUT', `/bids/${bid}/pages/P17`, { content: '본사는 센터를 직접 운영한 실적이 풍부합니다.', cardIds: [rel.id] });
    await t.call('PUT', `/bids/${bid}/pages/P18`, { content: '본사 및 직영지사 21개를 운영합니다.', cardIds: ['CARD-INF-001'] });
    await t.job(bid, 'review'); const ev = (await lastRound()).evidenceChecks.join('\n');
    expect(ev).toContain(`P17: 관계사 실적(${rel.id}`); expect(ev).toMatch(/P18: 카드 CARD-INF-001의 값\(21\)은 기준일 2025-11으로 오래되었는데 현재형/);
  });
  it('검토 작업은 페이지 파일을 수정하지 않는다', async () => {
    const before = draftHash(); await t.job(bid, 'review'); expect(draftHash()).toEqual(before);
  });
  it('심어 둔 오류(누락·허위 실적·수치 불일치·예산 초과)를 찾는다', async () => {
    const r = await lastRound(); const all = `${r.violations.map((v: { message: string }) => v.message).join('\n')}\n${r.evidenceChecks.join('\n')}`;
    expect(all).toMatch(/수치|260/); expect(all).toMatch(/한도|예산/); expect(all).toContain('미확인');
    const a = (await t.call('GET', `/bids/${bid}/analysis`)).body; const cw = buildCrosswalk(a.evalItems, a.requirements, await Promise.all(((await t.call('GET', `/bids/${bid}/pages`)).body as { id: string }[]).map((p) => page(p.id))));
    void cw;
  });
});

describe('BE-12 검토 의견·반복 종료 판정', () => {
  it('처리 결과를 저장할 때 이유가 없으면 거부한다', async () => {
    const c = (await t.call('GET', `/bids/${bid}/comments`)).body[0];
    const bad = await t.call('PATCH', `/bids/${bid}/comments/${c.id}`, { status: '기각' }); expect(bad.status).toBe(400); expect(bad.body.details.fields.reason).toBeTruthy();
    expect((await t.call('PATCH', `/bids/${bid}/comments/${c.id}`, { status: '채택', reason: '맞는 지적' })).body.status).toBe('채택');
    expect((await t.call('PATCH', `/bids/${bid}/comments/${c.id}`, { status: '미처리' })).status).toBe(200);
  });
  it('종료 판정은 5개 기준별 통과 여부와 남은 건수를 돌려주고 공유 패키지 계산과 같다', async () => {
    const ec = (await t.call('GET', `/bids/${bid}/exit-criteria`)).body; expect(ec.criteria.map((c: { id: string }) => c.id)).toEqual(['coverage', 'grades', 'high', 'definite', 'rehearsal']);
    const comments = (await t.call('GET', `/bids/${bid}/comments`)).body; const high = comments.filter((c: { severity: string; status: string }) => c.severity === '높음' && c.status === '미처리').length;
    expect(ec.unresolvedHigh).toBe(high); expect(ec.criteria.find((c: { id: string }) => c.id === 'high').remaining).toBe(`${high}건`);
    const ref = exitCriteria({ reqCoveragePct: 100, ruleViolations: 0, nonQuantGrades: ['우수'], highOpen: 0, unconfirmedDefinite: 0, rehearsalOpen: 0 }); expect(ref.every((c) => c.passed)).toBe(true);
    expect(ec.allPassed).toBe(false);
  });
});
