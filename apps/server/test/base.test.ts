// BE-00 서버 기반 · BE-01 저장소 · BE-17 보안(경로)
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { start, type TestApp } from './helpers';
import { atomicWrite } from '../src/store';

let t: TestApp;
beforeAll(async () => { t = await start(); });
afterAll(async () => { await t.close(); });

describe('BE-00 서버 기반', () => {
  it('127.0.0.1에만 열린다', () => { expect((t.app.server.address() as { address: string }).address).toBe('127.0.0.1'); });
  it('필수 필드를 빼면 400과 필드별 오류', async () => {
    const r = await t.call('POST', '/bids', { client: 'x' });
    expect(r.status).toBe(400); expect(r.body.code).toBe('VALIDATION');
    expect(r.body.details.fields.name).toBeTruthy(); expect(r.body.details.fields.deadline).toBeTruthy();
    const r2 = await t.call('POST', '/bids', { name: 'a', deadline: 5 });
    expect(r2.status).toBe(400); expect(r2.body.details.fields.deadline).toContain('문자열');
  });
  it('오류 응답은 하나의 형식(code·message)', async () => {
    const notFound = await t.call('GET', '/bids/BID-9999'); const badReq = await t.call('POST', '/bids', {}); const unknown = await t.call('GET', '/nope'); const method = await t.call('DELETE', '/bids');
    for (const r of [notFound, badReq, unknown, method]) { expect(typeof r.body.code).toBe('string'); expect(typeof r.body.message).toBe('string'); }
    expect([notFound.status, badReq.status, unknown.status, method.status]).toEqual([404, 400, 404, 405]);
  });
  it('깨진 JSON은 400', async () => {
    const res = await fetch(`${t.base}/bids`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
    expect(res.status).toBe(400); expect((await res.json()).code).toBe('VALIDATION');
  });
  it('/health, /settings', async () => {
    const h = await t.call('GET', '/health'); expect(h.body.ok).toBe(true); expect(h.body.mode).toBe('real'); expect(h.body.extractor).toBe('pdftotext');
    const s = await t.call('GET', '/settings'); expect(s.body.bodyPageLimit).toBe(40);
  });
  it('로그에 요청 본문·카드 내용·RFP 본문이 남지 않는다', async () => {
    const secret = '비밀검색어-홍길동-123';
    await t.call('POST', '/bids', { name: '로그시험', deadline: '2030-01-01', client: secret });
    await t.call('POST', '/profile/cards', { type: '인증', areaId: 'AR-1', claim: secret, asOf: '2026-01' });
    const log = fs.readFileSync(path.join(t.root, '.logs', 'server.log'), 'utf8');
    expect(log.length).toBeGreaterThan(0); expect(log).not.toContain(secret); expect(log).toContain('POST /bids');
  });
});

describe('BE-01 작업 폴더 저장소', () => {
  it('입찰 생성 시 폴더 구조와 decisions.jsonl이 생긴다', async () => {
    const r = await t.call('POST', '/bids', { name: '폴더시험', deadline: '2030-01-01', client: '발주처' });
    expect(r.status).toBe(200);
    const dir = path.join(t.root, 'bids', '폴더시험');
    for (const d of ['source', '1-analysis', '2-strategy', '3-draft', '4-review', 'out']) expect(fs.statSync(path.join(dir, d)).isDirectory()).toBe(true);
    expect(fs.existsSync(path.join(dir, 'decisions.jsonl'))).toBe(true); expect(fs.existsSync(path.join(dir, 'bid.json'))).toBe(true);
  });
  it('입찰명에 경로 문자가 있으면 거부', async () => {
    for (const name of ['../evil', 'a/b', 'a\\b', '..', 'x:y']) { const r = await t.call('POST', '/bids', { name, deadline: '2030-01-01' }); expect(r.status, name).toBe(400); }
    expect(fs.existsSync(path.join(t.root, 'evil'))).toBe(false);
  });
  it('같은 이름 입찰은 409', async () => { const r = await t.call('POST', '/bids', { name: '폴더시험', deadline: '2030-01-01' }); expect(r.status).toBe(409); });
  it('예시 입찰: 폴더 복사, 결과 출처는 sample', async () => {
    const r = await t.call('POST', '/bids/sample?full=1'); expect(r.status).toBe(200); expect(r.body.isSample).toBe(true);
    const dir = path.join(t.root, 'bids', r.body.name);
    const a = JSON.parse(fs.readFileSync(path.join(dir, '1-analysis', 'analysis.json'), 'utf8'));
    expect(a.purpose.source).toBe('sample'); expect([...a.requirements, ...a.evalItems].every((x: { source: string }) => x.source === 'sample')).toBe(true);
    const m = JSON.parse(fs.readFileSync(path.join(dir, '2-strategy', 'matrix.json'), 'utf8')); expect(m.every((c: { source: string }) => c.source === 'sample')).toBe(true);
    expect(fs.existsSync(path.join(dir, '3-draft', 'P05.md'))).toBe(true);
  });
  it('원자적 저장: 기존 파일은 저장 중 끊겨도 온전하다(임시 파일 → 교체)', () => {
    const f = path.join(t.root, 'atomic.json'); atomicWrite(f, JSON.stringify({ v: 1 }));
    const orig = fs.renameSync; // 교체 직전에 끊긴 상황을 흉내: 임시 파일만 남고 원본은 그대로여야 한다
    (fs as { renameSync: unknown }).renameSync = () => { throw new Error('crash'); };
    try { expect(() => atomicWrite(f, JSON.stringify({ v: 2, big: 'x'.repeat(100000) }))).toThrow(); } finally { (fs as { renameSync: unknown }).renameSync = orig; }
    expect(JSON.parse(fs.readFileSync(f, 'utf8'))).toEqual({ v: 1 });
  });
  it('페이지 저장 3회·되돌리기 1회 → 이력 4판, 되돌리기는 새 판', async () => {
    const id = (await t.call('POST', '/bids/sample?full=1')).body.id;
    const before = (await t.call('GET', `/bids/${id}/pages/P05/versions`)).body.length; // 초안 생성 시 1판
    for (const c of ['A', 'B', 'C']) { const r = await t.call('PUT', `/bids/${id}/pages/P05`, { content: `본문 ${c}` }); expect(r.status).toBe(200); }
    const p = await t.call('GET', `/bids/${id}/pages/P05`); const v = p.body.version;
    const restore = await t.call('POST', `/bids/${id}/pages/P05/restore`, { version: v - 2 });
    expect(restore.body.version).toBe(v + 1); expect(restore.body.content).toBe('본문 A');
    const vs = (await t.call('GET', `/bids/${id}/pages/P05/versions`)).body; expect(vs.length).toBe(before + 4);
    expect(vs[0].restoredFrom).toBe(v - 2);
    const files = fs.readdirSync(path.join(t.root, 'bids', (await t.call('GET', `/bids/${id}`)).body.bid.name, '3-draft', '.history')).filter((f) => f.startsWith('P05.'));
    expect(files.length).toBe(before + 4);
  });
  it('baseVersion이 다르면 409(덮어쓰기 방지)', async () => {
    const id = (await t.call('GET', '/bids')).body.find((b: { isSample: boolean }) => b.isSample).id;
    const p = (await t.call('GET', `/bids/${id}/pages/P05`)).body;
    expect((await t.call('PUT', `/bids/${id}/pages/P05`, { content: 'z', baseVersion: p.version - 1 })).status).toBe(409);
  });
  it('서버를 다시 띄워도 데이터가 그대로다', async () => {
    const t2 = await start({ workspace: t.root });
    try { const l = (await t2.call('GET', '/bids')).body; expect(l.length).toBe((await t.call('GET', '/bids')).body.length); } finally { await t2.close(); }
  });
});

describe('BE-17 접근 범위', () => {
  it('경로 조작이 들어간 URL·파일명은 작업 폴더 밖을 건드리지 못한다', async () => {
    const id = (await t.call('POST', '/bids', { name: '경로시험', deadline: '2030-01-01' })).body.id;
    const up = await t.upload(id, '../../evil.pdf', Buffer.from('%PDF-1.4 x'));
    // 파일명의 경로 부분은 버려지고(또는 거부되고) 원본은 항상 source/ 안에만 저장된다
    if (up.status === 200) expect(fs.existsSync(path.join(t.root, 'bids', '경로시험', 'source', up.body.fileName))).toBe(true); else expect(up.status).toBe(400);
    expect(fs.existsSync(path.join(t.root, 'bids', 'evil.pdf'))).toBe(false);
    expect((await t.call('GET', `/bids/..%2F..%2Fetc`)).status).toBe(404);
    expect(fs.existsSync(path.join(t.root, '..', 'evil.pdf'))).toBe(false);
  });
});
