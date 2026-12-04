// BE-04 RFP 분석 · BE-05 역량 프로파일 · BE-06 적합도 · BE-07 전략 (S02·S03·S04·S06, T02·T03, R05·R06)
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as fx from '@jm/fixtures';
import { leverRanking } from '@jm/shared';
import { start, makePdf, type TestApp } from './helpers';
import { fixtureAdapter, fixtureAnalysis } from '../src/ai/fixture';
import type { AiAdapter, AiRequest } from '../src/ai/types';
import type { JobKind } from '@jm/shared';

const override: Partial<Record<JobKind, (base: any, req: AiRequest) => unknown>> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
const adapter: AiAdapter = { name: 'fake', resultSource: 'ai', async run(req) { const base = await fixtureAdapter.run(req); return override[req.kind] ? override[req.kind]!(base, req) : base; } };

let t: TestApp; let bid: string;
beforeAll(async () => {
  t = await start({ adapter });
  bid = (await t.call('POST', '/bids', { name: '도메인시험', deadline: '2030-01-01' })).body.id;
  await t.upload(bid, 'rfp.pdf', makePdf(['- 1 - RFP']));
});
afterAll(async () => { await t.close(); });
const card = (o: Record<string, unknown>) => t.call('POST', '/profile/cards', { type: '수행실적', areaId: 'AR-6', claim: '시험 카드', asOf: '2026-01', ...o });

describe('BE-04 RFP 분석', () => {
  it('분석 결과: 핵심 관심사 3종·평가표 배점·등급 구간(S01·T01)', async () => {
    expect((await t.job(bid, 'analyze')).status).toBe('done');
    const a = (await t.call('GET', `/bids/${bid}/analysis`)).body;
    const hb = a.hotButtons.map((h: { text: string }) => h.text).join(' ');
    for (const k of ['신규', '미스매칭', '관광']) expect(hb).toContain(k);
    expect(a.hotButtons.every((h: { rfpRef: { pdfPage: number } | null }) => h.rfpRef?.pdfPage)).toBe(true);
    const ev = a.evalItems.filter((e: { quantitative: boolean; price?: boolean }) => !e.quantitative && !e.price);
    expect(ev.map((e: { points: number }) => e.points).sort((x: number, y: number) => y - x)).toEqual([25, 20, 15, 10, 10]);
    expect(ev.every((e: { grades: unknown[] }) => e.grades.length >= 4)).toBe(true);
  });
  it('득점 레버 1·2위는 신규사업제안·사업관리역량(S02)', async () => {
    const lv = (await t.call('GET', `/bids/${bid}/lever`)).body; const ranked = lv.filter((x: { rank: number | null }) => x.rank).sort((x: { rank: number }, y: { rank: number }) => x.rank - y.rank);
    expect(ranked[0].item.name).toContain('신규사업'); expect(ranked[1].item.name).toContain('사업관리'); expect(ranked[0].gap).toBeGreaterThan(0);
    expect(leverRanking(fx.analysis.evalItems)[0].rank).toBeDefined();
  });
  it('필수 요구사항에 관광인 홈페이지 개선방안이 있다', async () => {
    const a = (await t.call('GET', `/bids/${bid}/analysis`)).body;
    expect(a.requirements.some((r: { text: string; level: string }) => r.text.includes('홈페이지') && r.level === '필수')).toBe(true);
  });
  it('모든 항목에 rfpRef가 있고, 없으면 경고로 알린다', async () => {
    override.analyze = (b) => { const x = JSON.parse(JSON.stringify(b)); x.requirements[0].rfpRef = null; return x; };
    const j = await t.job(bid, 'analyze'); delete override.analyze;
    const n = Number(/항목 (\d+)건/.exec(j.warnings.join())![1]); expect(n).toBeGreaterThanOrEqual(1);
    await t.job(bid, 'analyze');
  });
  it('규칙 기준값은 RFP 분석 결과에서 온다(가상 2027 RFP 상한 35쪽)', async () => {
    for (const k of ['fit', 'strategy', 'outline', 'draft']) expect((await t.job(bid, k)).status).toBe('done');
    const r40 = (await t.job(bid, 'review')); expect(r40.status).toBe('done');
    const r1 = (await t.call('GET', `/bids/${bid}/reviews/1`)).body; expect(r1.violations.some((v: { group: string }) => v.group === '분량')).toBe(false);
    override.analyze = () => { const a = fixtureAnalysis(); a.rules!.bodyPageLimit = 35; return a; };
    await t.job(bid, 'analyze'); delete override.analyze;
    await t.job(bid, 'review'); const r2 = (await t.call('GET', `/bids/${bid}/reviews/2`)).body;
    const v = r2.violations.find((x: { group: string }) => x.group === '분량'); expect(v.expected).toBe('35쪽 이하');
    await t.job(bid, 'analyze');
  });
  it('이전 판 RFP가 있으면 변경 대조표를 낸다', async () => {
    override.analyze = (b) => ({ ...b, changes: ['성과목표', '과업 변경', '예산', '신규사업 건수', '배점'].map((area) => ({ area, previous: 'a', current: 'b' })) });
    await t.job(bid, 'analyze'); delete override.analyze;
    const c = (await t.call('GET', `/bids/${bid}/analysis/changes`)).body; expect(c.length).toBe(5); expect(c[0].area).toBe('성과목표');
  });
});

describe('BE-05 역량 프로파일', () => {
  it('상태를 넣어 생성해도 새 카드는 미확인', async () => {
    const r = await card({ status: 'confirmed', confirmedBy: '홍' }); expect(r.status).toBe(200); expect(r.body.status).toBe('unconfirmed'); expect(r.body.confirmedBy).toBeUndefined();
  });
  it('확인됨 변경은 확인자·확인일·증빙 위치가 필요하다. PATCH로 상태는 못 바꾼다', async () => {
    const c = (await card({})).body;
    const bad = await t.call('POST', `/profile/cards/${c.id}/status`, { status: 'confirmed' }); expect(bad.status).toBe(400); expect(Object.keys(bad.body.details.fields).sort()).toEqual(['confirmedAt', 'confirmedBy', 'evidenceLoc']);
    await t.call('PATCH', `/profile/cards/${c.id}`, { status: 'confirmed', claim: '고친 문장' }); expect((await t.call('GET', `/profile/cards/${c.id}`)).body.status).toBe('unconfirmed');
    const ok = await t.call('POST', `/profile/cards/${c.id}/status`, { status: 'confirmed', confirmedBy: '담당', confirmedAt: '2026-12-01', evidenceLoc: '증빙 파일' }); expect(ok.body.status).toBe('confirmed');
  });
  it('관계사 카드는 수행 법인이 필요하고, JM 직접 실적 집계에 합산되지 않는다(T02)', async () => {
    expect((await card({ entity: '관계사' })).status).toBe(400);
    const own = (await card({ claim: 'JM 직접 실적 2억', numbers: '계약 2억', asOf: '2025-06' })).body; const rel = (await card({ claim: '관계사 실적 5억', numbers: '계약 5억', entity: '관계사', entityName: '㈜제이엠', asOf: '2025-06' })).body;
    const old = (await card({ claim: '오래된 실적 3억', numbers: '계약 3억', asOf: '2020-01' })).body; const small = (await card({ claim: '작은 실적', numbers: '계약 0.5억', asOf: '2025-06' })).body;
    for (const c of [own, rel, old, small]) await t.call('POST', `/profile/cards/${c.id}/status`, { status: 'confirmed', confirmedBy: 'a', confirmedAt: '2026-01-01', evidenceLoc: 'x' });
    const s = (await t.call('GET', '/profile/similar')).body; const by = (id: string) => s.rows.find((r: { cardId: string }) => r.cardId === id).bucket;
    expect([by(own.id), by(rel.id), by(old.id), by(small.id)]).toEqual(['qualified', 'related', 'old', 'small']);
  });
  it('사용 중인 카드는 지울 수 없고 사용처를 알려 준다', async () => {
    const used = (await t.call('GET', '/profile/cards')).body.find((c: { id: string }) => c.id === 'CARD-PER-001');
    const r = await t.call('DELETE', `/profile/cards/${used.id}`); expect(r.status).toBe(409); expect(r.body.code).toBe('IN_USE'); expect(r.body.details.usages.length).toBeGreaterThan(0); expect(r.body.message).toContain('사용 금지');
    const free = (await card({ claim: '지울 카드' })).body; expect((await t.call('DELETE', `/profile/cards/${free.id}`)).status).toBe(200);
  });
  it('같은 수치를 다르게 적은 카드를 충돌로 표시한다(R05)', async () => {
    const c = (await t.call('GET', '/profile/conflicts')).body; const k = c.find((x: { key: string }) => x.key === '2024 취업자');
    expect(k.cardIds.sort()).toEqual(['CARD-RES-002', 'CARD-RES-003']); expect(k.values.join()).toContain('258'); expect(k.values.join()).toContain('260');
  });
  it('profile-extract로 카드 후보 20건 이상이 모두 미확인으로 등록된다', async () => {
    const before = (await t.call('GET', '/profile/cards')).body.length;
    override['profile-extract'] = () => ({ cards: Array.from({ length: 22 }, (_, i) => ({ type: '성과', areaId: 'AR-6', claim: `추출 후보 ${i}`, asOf: '2025-11', status: 'confirmed' })) });
    expect((await t.job(bid, 'profile-extract')).status).toBe('done'); delete override['profile-extract'];
    const after = (await t.call('GET', '/profile/cards')).body; expect(after.length - before).toBe(22);
    expect(after.filter((c: { claim: string }) => c.claim.startsWith('추출 후보')).every((c: { status: string }) => c.status === 'unconfirmed')).toBe(true);
  });
});

describe('BE-06 적합도 (S03)', () => {
  it('자격 근거가 미확인뿐이면 확인 필요, 확인되면 충족', async () => {
    const f = (await t.call('GET', `/bids/${bid}/fit`)).body; const q = f.items.find((i: { key: string }) => i.key === 'qualification');
    expect(q.result).toBe('확인 필요');
    await t.call('POST', '/profile/cards/CARD-PER-001/status', { status: 'confirmed', confirmedBy: 'a', confirmedAt: '2026-01-01', evidenceLoc: 'x' });
    expect((await t.call('GET', `/bids/${bid}/fit`)).body.items.find((i: { key: string }) => i.key === 'qualification').result).toBe('충족');
    await t.call('POST', '/profile/cards/CARD-PER-001/status', { status: 'unconfirmed' });
  });
  it('6항목 각각 결과·근거 카드 id·설명이 있다', async () => {
    const f = (await t.call('GET', `/bids/${bid}/fit`)).body; expect(f.items.map((i: { key: string }) => i.key).sort()).toEqual(['area', 'burden', 'competition', 'lever', 'qualification', 'score']);
    for (const i of f.items) { expect(i.result).toBeTruthy(); expect(Array.isArray(i.cardIds)).toBe(true); expect(i.explanation.length).toBeGreaterThan(5); }
  });
  it('경쟁 상황은 담당자 메모만 근거: 메모 없으면 담당자 입력 필요', async () => {
    const get = async () => (await t.call('GET', `/bids/${bid}/fit`)).body.items.find((i: { key: string }) => i.key === 'competition');
    expect((await get()).result).toBe('담당자 입력 필요');
    await t.call('PUT', `/bids/${bid}/memo`, { text: '현 수행기관은 A사' }); const c = await get(); expect(c.result).toBe('담당자 메모 반영'); expect(c.explanation).toContain('A사');
  });
  it('다른 유형 RFP는 해당 사업영역으로 매칭된다(결과의 area 항목을 그대로 담는다)', async () => {
    const id2 = (await t.call('POST', '/bids', { name: '국방전직시험', deadline: '2030-01-01' })).body.id; await t.upload(id2, 'rfp.pdf', makePdf(['- 1 - RFP']));
    await t.job(id2, 'analyze'); override.fit = (b) => ({ ...b, items: b.items.map((i: { key: string }) => (i.key === 'area' ? { ...i, result: '핵심', explanation: '「공공 전직지원」 영역이 핵심이다', cardIds: ['CARD-PER-002'] } : i)) });
    await t.job(id2, 'fit'); delete override.fit;
    expect((await t.call('GET', `/bids/${id2}/fit`)).body.items.find((i: { key: string }) => i.key === 'area').explanation).toContain('공공 전직지원');
  });
});

describe('BE-07 전략', () => {
  const themes = async () => (await t.call('GET', `/bids/${bid}/win-themes`)).body;
  it('매트릭스: 모든 평가항목 행에 판정이 있고 사용 금지·G2 제외 카드는 연결되지 않는다', async () => {
    expect((await t.job(bid, 'strategy')).status).toBe('done');
    const ev = (await t.call('GET', `/bids/${bid}/analysis`)).body.evalItems.filter((e: { price?: boolean }) => !e.price); const m = (await t.call('GET', `/bids/${bid}/matrix`)).body;
    for (const e of ev) expect(m.some((c: { evalItemId: string; verdict: string }) => c.evalItemId === e.id && c.verdict)).toBe(true);
    await t.call('POST', '/profile/cards/CARD-PER-003/status', { status: 'banned' });
    const put = await t.call('PUT', `/bids/${bid}/matrix`, m.map((c: { cardIds: string[] }, i: number) => (i === 0 ? { ...c, cardIds: ['CARD-PER-003'] } : c))); expect(put.status).toBe(400);
    await t.job(bid, 'strategy'); expect(JSON.stringify((await t.call('GET', `/bids/${bid}/matrix`)).body)).not.toContain('CARD-PER-003');
    await t.call('POST', '/profile/cards/CARD-PER-003/status', { status: 'unconfirmed' });
  });
  it('AI 결과에 평가항목 행이 빠지면 「위험」으로 채운다', async () => {
    override.strategy = (b) => ({ ...b, matrix: b.matrix.slice(1) }); const j = await t.job(bid, 'strategy'); delete override.strategy;
    expect(j.warnings.join()).toContain('위험으로 채웠습니다'); expect(j.status).toBe('done');
  });
  it('테마 후보는 5칸이 채워지거나 확인 필요로 표시된다', async () => {
    for (const th of await themes()) { for (const k of ['hotButtonId', 'how', 'benefit', 'evidence']) expect(String(th[k]).length, `${th.id}.${k}`).toBeGreaterThan(0); expect(th.cardIds.length + th.kpiIds.length).toBeGreaterThan(0); }
  });
  it('일반 테마 「맞춤형 1:1 상담 강화」는 고유성 검증에서 탈락(S04)', async () => {
    override.strategy = (b) => ({ ...b, themes: [...b.themes, { ...b.themes[0], id: 'WT-X', name: '맞춤형 1:1 상담 강화', how: '맞춤형 1:1 상담을 연 100회 강화한다', selected: true }] });
    await t.job(bid, 'strategy'); delete override.strategy;
    const x = (await themes()).find((th: { id: string }) => th.id === 'WT-X'); const u = x.checks.find((c: { key: string }) => c.key === 'unique');
    expect(u.result).toBe('fail'); expect(x.selected).toBe(false); expect(u.reason).toContain('일반');
    await t.job(bid, 'strategy');
  });
  it('미확보 협력을 확보한 것처럼 쓴 문장은 계획 문체로 바뀐다(T03)', async () => {
    override.strategy = (b) => { const x = JSON.parse(JSON.stringify(b)); x.themes[0].how = '채용 협력 기업 30개사를 이미 확보했습니다'; x.themes[0].cardIds = ['CARD-NET-001']; return x; };
    await t.job(bid, 'strategy'); delete override.strategy;
    const th = (await themes())[0]; expect(th.how).not.toContain('확보했습니다'); expect(th.how).toContain('확보하겠습니다');
    await t.job(bid, 'strategy');
  });
  it('신규사업 예산 합계가 한도를 넘으면 탐지하고 조정안을 낸다(S06)', async () => {
    const items = [{ id: 'a', name: '인건비', amount: 9000, fixed: true }, { id: 'b', name: '운영비', amount: 7400, fixed: false }];
    const r = (await t.call('POST', `/bids/${bid}/checks/budget`, { items })).body;
    expect(r.total).toBe(16400); expect(r.over).toBe(1400); expect(r.violations[0].code).toBe('OVER_LIMIT'); expect(r.adjusted.reduce((s: number, l: { amount: number }) => s + l.amount, 0)).toBeLessThanOrEqual(15000);
    expect((await t.call('POST', `/bids/${bid}/checks/budget`, {})).status).toBe(400);
  });
  it('테마는 최대 3개만 선택할 수 있다', async () => {
    const th = await themes(); const full = th.map((x: { id: string }) => ({ ...x, selected: false }));
    const pass = th.filter((x: { checks: { result: string }[] }) => x.checks.every((c) => c.result === 'pass'));
    expect(pass.length).toBeGreaterThanOrEqual(3);
    const four = full.map((x: { id: string }) => ({ ...x, selected: pass.slice(0, 4).some((p: { id: string }) => p.id === x.id) }));
    if (pass.length >= 4) expect((await t.call('PUT', `/bids/${bid}/win-themes`, four)).status).toBe(400);
    const three = full.map((x: { id: string }) => ({ ...x, selected: pass.slice(0, 3).some((p: { id: string }) => p.id === x.id) })); expect((await t.call('PUT', `/bids/${bid}/win-themes`, three)).status).toBe(200);
  });
  it('예산 반례(R06 구조 누락)를 규칙 검사가 잡는다', async () => {
    await t.job(bid, 'outline');
    const p = (await t.call('GET', `/bids/${bid}/new-programs`)).body; p.programs.push({ id: 'NP-9', hotButtonId: '', name: '구조 없는 사업', definition: '', target: '', content: '내용만', cardIds: [], clientResources: '', budget: [], schedule: '', kpiIds: [], kpiNote: '', indicatorContribution: '', risks: '', source: 'human' });
    expect((await t.call('PUT', `/bids/${bid}/new-programs`, p)).status).toBe(200); await t.job(bid, 'draft'); await t.job(bid, 'review');
    const last = (await t.call('GET', `/bids/${bid}/reviews`)).body.length; const r = (await t.call('GET', `/bids/${bid}/reviews/${last}`)).body;
    expect(r.violations.some((v: { message: string }) => v.message.includes('구조 없는 사업') && v.message.includes('예산'))).toBe(true);
  });
});
