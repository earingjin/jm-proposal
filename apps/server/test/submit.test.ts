// BE-14 결정 기록 · BE-15 출력 · BE-13 리허설(T07) · BE-16 결과 학습
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { start, type TestApp } from './helpers';
import { readZip } from '../src/zip';

let t: TestApp; let bid: string; let dir: string;
const dl = async (id: string) => { const r = await fetch(`${t.base}/bids/${bid}/exports/${id}`); return { status: r.status, buf: Buffer.from(await r.arrayBuffer()) }; };
const dec = (kind: string, result = '승인', extra: Record<string, unknown> = {}) => t.call('POST', `/bids/${bid}/decisions`, { kind, result, decider: '홍길동', reason: '검토 완료', ...extra });

beforeAll(async () => { t = await start(); const r = await t.call('POST', '/bids/sample?full=1'); bid = r.body.id; dir = path.join(t.root, 'bids', r.body.name); });
afterAll(async () => { await t.close(); });

describe('BE-14 결정 기록', () => {
  it('결정자·이유가 없으면 거부한다', async () => {
    expect((await t.call('POST', `/bids/${bid}/decisions`, { kind: 'G1', result: '승인', decider: '', reason: 'x' })).status).toBe(400);
    expect((await t.call('POST', `/bids/${bid}/decisions`, { kind: 'G1', result: '승인', decider: 'a' })).status).toBe(400);
  });
  it('G4 승인은 원가 확인 없이는 거부한다', async () => {
    expect((await dec('G4')).status).toBe(400);
    expect((await dec('G4', '승인', { costConfirmed: true })).status).toBe(200);
  });
  it('G5 승인은 G1·G3·G4 승인과 종료 기준 통과가 선행되어야 한다', async () => {
    const r = await dec('G5', '승인', { sub: '제출' }); expect(r.status).toBe(409); expect(r.body.code).toBe('PRECONDITION');
    expect((await dec('G5', '승인')).status).toBe(400); // sub 없음
  });
  it('기록은 추가만 되고 기존 기록은 그대로 남는다', async () => {
    await dec('G1', '보류'); await dec('G1', '승인');
    const d = (await t.call('GET', `/bids/${bid}/decisions`)).body; const g1 = d.history.filter((h: { kind: string }) => h.kind === 'G1');
    expect(g1.map((h: { result: string }) => h.result)).toEqual(['보류', '승인']); expect(d.current.G1.result).toBe('승인');
    expect((await t.call('DELETE', `/bids/${bid}/decisions/${g1[0].id}`)).status).toBeGreaterThanOrEqual(400);
  });
  it('테마가 바뀌면 G3 재검토 표시가 붙는다', async () => {
    await dec('G3', '승인'); const th = (await t.call('GET', `/bids/${bid}/win-themes`)).body;
    th[0].how = `${th[0].how} 보강`; await t.call('PUT', `/bids/${bid}/win-themes`, th);
    expect((await t.call('GET', `/bids/${bid}/decisions`)).body.recheck).toContain('G3');
  });
});

describe('BE-15 출력', () => {
  it('PPTX는 쪽수 + 표지 + 조견표 장수이고 G5 전에는 「검토용」이다', async () => {
    const f = (await t.call('POST', `/bids/${bid}/exports`, { kind: 'pptx' })).body; expect(f.review).toBe(true); expect(f.fileName).toContain('검토용');
    const z = readZip((await dl(f.id)).buf); const slides = [...z.keys()].filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k));
    const pages = (await t.call('GET', `/bids/${bid}/pages`)).body.length; expect(slides.length).toBe(pages + 2);
    const all = slides.map((k) => z.get(k)!.toString('utf8')).join('\n'); expect(all).not.toContain('확인 필요'); expect(all).not.toContain('입력 필요');
    expect(z.get('ppt/slides/slide2.xml')!.toString('utf8')).toContain('조견표');
  });
  it('DOCX·조견표·발표 원고도 만들어진다', async () => {
    for (const kind of ['docx', 'crosswalk', 'script']) { const f = (await t.call('POST', `/bids/${bid}/exports`, { kind })).body; expect((await dl(f.id)).buf.length, kind).toBeGreaterThan(50); }
    expect((await t.call('GET', `/bids/${bid}/exports`)).body.length).toBeGreaterThanOrEqual(4);
  });
  it('마스킹 안 된 성명이 남아 있으면 EXPORT_BLOCKED로 멈춘다', async () => {
    const p = (await t.call('GET', `/bids/${bid}/pages/P08`)).body; await t.call('PUT', `/bids/${bid}/pages/P08`, { content: `${p.content}\n담당자는 김철수입니다.` });
    const r = await t.call('POST', `/bids/${bid}/exports`, { kind: 'pptx' }); expect(r.status).toBe(409); expect(r.body.code).toBe('EXPORT_BLOCKED');
    await t.call('PUT', `/bids/${bid}/pages/P08`, { content: p.content });
  });
  it('쪽이 바뀌면 이전 출력물은 최신 아님으로 표시된다', async () => {
    const list = (await t.call('GET', `/bids/${bid}/exports`)).body; const p = (await t.call('GET', `/bids/${bid}/pages/P09`)).body;
    await t.call('PUT', `/bids/${bid}/pages/P09`, { content: `${p.content} ` }); expect((await t.call('GET', `/bids/${bid}/exports`)).body.some((e: { stale: boolean }) => e.stale)).toBe(list.length > 0);
  });
});

describe('BE-13 리허설 (T07)', () => {
  it('원고가 본문 쪽에 묶여 있고 쪽을 고치면 「최신 아님」이 된다', async () => {
    let r = (await t.call('GET', `/bids/${bid}/rehearsal`)).body; expect(r.script.length).toBeGreaterThan(0);
    const pid = r.script[0].pageId; const p = (await t.call('GET', `/bids/${bid}/pages/${pid}`)).body;
    await t.call('PUT', `/bids/${bid}/pages/${pid}`, { content: `${p.content}\n보강 문장입니다.` });
    r = (await t.call('GET', `/bids/${bid}/rehearsal`)).body; expect(r.state).toBe('최신 아님'); expect(r.stalePages).toContain(pid);
  });
  it('다시 만들어도 사람이 쓴 답변은 남고 이전 원고로 되돌릴 수 있다', async () => {
    const cur = (await t.call('GET', `/bids/${bid}/rehearsal`)).body; cur.qa[0].a = '사람이 쓴 답변'; cur.qa[0].edited = true; await t.call('PUT', `/bids/${bid}/rehearsal`, cur);
    expect((await t.job(bid, 'rehearsal')).status).toBe('done');
    const after = (await t.call('GET', `/bids/${bid}/rehearsal`)).body; expect(JSON.stringify(after.qa)).toContain('사람이 쓴 답변'); expect(after.canRestore).toBe(true);
    expect((await t.call('POST', `/bids/${bid}/rehearsal/restore`)).status).toBe(200);
  });
  it('연습에서 막힌 곳을 등록하면 검토 의견이 생긴다', async () => {
    const cur = (await t.call('GET', `/bids/${bid}/rehearsal`)).body; cur.practice = [{ id: 'PR-T', pageId: 'P05', note: '답변 막힘', registered: true }];
    await t.call('PUT', `/bids/${bid}/rehearsal`, cur); expect((await t.call('GET', `/bids/${bid}/comments`)).body.some((c: { id: string }) => c.id === 'CM-RH-PR-T')).toBe(true);
  });
});

describe('BE-16 결과 학습', () => {
  it('결과·점수·심사의견이 없으면 거부한다', async () => {
    const r = await t.call('POST', `/bids/${bid}/result`, { outcome: '실주' }); expect(r.status).toBe(400); expect(r.body.details.fields.score).toBeTruthy();
  });
  it('입력하면 입찰이 잠기고 교훈 파일이 생기며 모의 평가와 비교된다', async () => {
    const r = await t.call('POST', `/bids/${bid}/result`, { outcome: '실주', score: 70, scores: {}, feedback: '실적 근거 부족', lessons: '근거를 먼저 확인한다' });
    expect(r.status).toBe(200); expect(r.body.closed).toBe(true);
    const root = t.root; const files = fs.readdirSync(path.join(root, 'knowledge', 'lessons')); expect(files.some((f) => f.endsWith('.md'))).toBe(true); expect(files.some((f) => f.endsWith('.json'))).toBe(true);
    expect((await t.call('PUT', `/bids/${bid}/pages/P05`, { content: 'x' })).status).toBe(423);
    const cmp = await t.call('GET', `/bids/${bid}/result/compare`); expect(cmp.status).toBe(200); expect(Array.isArray(cmp.body)).toBe(true);
    void dir;
  });
});
