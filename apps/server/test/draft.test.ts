// BE-08 작성 · BE-09 조견표·테마 추적 (T03·T04, S05, R04)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildCrosswalk, findDefiniteClaims, findForbiddenPhrases, findInternalPhrases, trackThemes } from '@jm/shared';
import { start, type TestApp } from './helpers';
import { fixtureAdapter, fixtureAnalysis } from '../src/ai/fixture';
import type { AiAdapter } from '../src/ai/types';

let limit = 0; let blank = false;
const adapter: AiAdapter = { name: 'fake', resultSource: 'ai', async run(req) { const b = await fixtureAdapter.run(req); if (req.kind === 'analyze' && limit) { const a = fixtureAnalysis(); a.rules!.bodyPageLimit = limit; return a; } if (req.kind === 'outline' && blank) { const o = JSON.parse(JSON.stringify(b)); for (const e of o.entries) if (e.kind === 'body') e.pages = 0; return o; } return b; } };

let t: TestApp; let bid: string; let dir: string;
const sha = (f: string) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const draftDir = () => path.join(dir, '3-draft');
const hashes = () => Object.fromEntries(fs.readdirSync(draftDir()).filter((f) => /^P\d+\.(md|json)$/.test(f)).map((f) => [f, sha(path.join(draftDir(), f))]));

beforeAll(async () => {
  t = await start({ adapter }); const r = await t.call('POST', '/bids/sample?full=1'); bid = r.body.id; dir = path.join(t.root, 'bids', r.body.name);
});
afterAll(async () => { await t.close(); });
const pages = async () => { const l = (await t.call('GET', `/bids/${bid}/pages`)).body as { id: string }[]; return Promise.all(l.map(async (p) => (await t.call('GET', `/bids/${bid}/pages/${p.id}`)).body)); };

describe('BE-08 작성', () => {
  it('전체 초안 후 모든 본문 페이지가 평가항목·요구·테마 연결을 갖는다', async () => {
    const ps = await pages(); expect(ps.length).toBe(20);
    for (const p of ps.filter((x: { id: string }) => !['P23', 'P24'].includes(x.id))) { expect(p.head, p.id).toBeTruthy(); expect(p.evalItemId, p.id).toBeTruthy(); expect(p.reqIds.length + p.themeIds.length, p.id).toBeGreaterThan(0); }
  });
  it('본문 파일에 「확인 필요」·「입력 필요」·검토 메모가 없고 메모 파일로 분리된다(T04)', async () => {
    for (const f of fs.readdirSync(draftDir()).filter((x) => /^P\d+\.md$/.test(x))) expect(findInternalPhrases(fs.readFileSync(path.join(draftDir(), f), 'utf8')), f).toEqual([]);
    const notes = fs.readdirSync(path.join(draftDir(), 'notes')).map((f) => fs.readFileSync(path.join(draftDir(), 'notes', f), 'utf8')).join('\n'); expect(notes).toContain('확인 필요');
  });
  it('금지 표현·미확인 카드 기반 확정 표현·마스킹 안 된 성명이 0건이다', async () => {
    const cards = (await t.call('GET', '/profile/cards')).body;
    for (const p of await pages()) { expect(findForbiddenPhrases(p.content), p.id).toEqual([]); expect(findDefiniteClaims(p, cards), p.id).toEqual([]); expect(p.content, p.id).not.toMatch(/김철수|이영희|박민수/); }
  });
  it('한 페이지를 다시 쓰면 다른 페이지 파일은 그대로다(T04)', async () => {
    const before = hashes(); const v = (await t.call('GET', `/bids/${bid}/pages/P07`)).body.version;
    const j = await t.job(bid, 'rewrite', { pageId: 'P07', instruction: '더 짧게' }); expect(j.status, j.error).toBe('done');
    const after = hashes(); const changed = Object.keys(after).filter((f) => after[f] !== before[f]);
    expect(changed.every((f) => f.startsWith('P07.'))).toBe(true); expect(changed.length).toBeGreaterThan(0);
    expect((await t.call('GET', `/bids/${bid}/pages/P07`)).body.version).toBe(v + 1);
    expect((await t.call('GET', `/bids/${bid}/pages/P07/notes`)).body.text).toContain('더 짧게');
  });
  it('사람이 쓴 페이지는 초안 재생성이 덮어쓰지 않는다', async () => {
    await t.call('PUT', `/bids/${bid}/pages/P08`, { content: '사람이 쓴 본문입니다.' });
    const j = await t.job(bid, 'draft'); expect(j.warnings.join()).toContain('P08'); expect((await t.call('GET', `/bids/${bid}/pages/P08`)).body.content).toBe('사람이 쓴 본문입니다.');
  });
  it('본문 쪽수 합계가 상한을 넘으면 작업 결과에 경고가 들어간다', async () => {
    limit = 20; await t.job(bid, 'analyze'); limit = 0;
    const j = await t.job(bid, 'outline'); expect(j.warnings.join()).toMatch(/상한 20쪽/);
    await t.job(bid, 'analyze');
  });
  it('쪽수가 비어 있는 목차는 공유 패키지 함수로 기본 배분한다', async () => {
    blank = true; const j = await t.job(bid, 'outline'); blank = false; expect(j.status, j.error).toBe('done');
    const o = (await t.call('GET', `/bids/${bid}/outline`)).body.entries.filter((e: { kind: string }) => e.kind === 'body');
    expect(o.every((e: { pages: number }) => e.pages >= 1)).toBe(true);
    const pc = (await t.call('GET', `/bids/${bid}/page-count`)).body; expect(pc.over).toBe(0); expect(pc.body).toBe(pc.limit);
    const lever = o.filter((e: { isLever?: boolean }) => e.isLever).reduce((s: number, e: { pages: number }) => s + e.pages, 0); expect(lever).toBeGreaterThan(o.length / 2);
  });
});

describe('BE-09 조견표·테마 추적', () => {
  it('API 결과가 공유 패키지 계산(화면 FE-11)과 같다', async () => {
    const api = (await t.call('GET', `/bids/${bid}/crosswalk`)).body; const a = (await t.call('GET', `/bids/${bid}/analysis`)).body; const ps = await pages();
    const outline = (await t.call('GET', `/bids/${bid}/outline`)).body.entries; const themes = (await t.call('GET', `/bids/${bid}/win-themes`)).body;
    expect(api.crosswalk).toEqual(buildCrosswalk(a.evalItems, a.requirements, ps)); expect(api.themes).toEqual(trackThemes(ps, outline, themes, a.evalItems));
  });
  it('관광인 홈페이지 개선방안 페이지가 없으면 해당 요구 id를 누락으로 보고한다(R04)', async () => {
    const a = (await t.call('GET', `/bids/${bid}/analysis`)).body; const req = a.requirements.find((r: { text: string; level: string }) => r.text.includes('홈페이지') && r.level === '필수');
    for (const p of await pages()) if (p.reqIds.includes(req.id)) await t.call('PUT', `/bids/${bid}/pages/${p.id}`, { reqIds: p.reqIds.filter((x: string) => x !== req.id) });
    const cw = (await t.call('GET', `/bids/${bid}/crosswalk`)).body.crosswalk; expect(cw.missingReqIds).toContain(req.id); expect(cw.coveragePct).toBeLessThan(100);
  });
  it('고배점 페이지에서 테마를 빼면 경고한다(S05)', async () => {
    const before = (await t.call('GET', `/bids/${bid}/crosswalk`)).body.themes.warnings.length;
    await t.call('PUT', `/bids/${bid}/pages/P12`, { themeIds: [] }); await t.call('PUT', `/bids/${bid}/pages/P13`, { themeIds: [] });
    const w = (await t.call('GET', `/bids/${bid}/crosswalk`)).body.themes.warnings; expect(w.length).toBeGreaterThan(before); expect(w.join()).toContain('P12');
  });
});
