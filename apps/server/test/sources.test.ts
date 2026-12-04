// BE-02 자료 등록·추출 (T01)
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import PptxGenJS from 'pptxgenjs';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import * as fx from '@jm/fixtures';
import { start, makePdf, RFP_PDF, type TestApp } from './helpers';

let t: TestApp; let bid: string;
beforeAll(async () => { t = await start(); bid = (await t.call('POST', '/bids', { name: '추출시험', deadline: '2030-01-01' })).body.id; });
afterAll(async () => { await t.close(); });
const hasRfp = fs.existsSync(RFP_PDF);

describe.skipIf(!hasRfp)('2026 RFP 실제 PDF', () => {
  let src: { id: string; pageCount: number; status: string; missingPages: number[] };
  it('모든 쪽이 한글 깨짐 없이 추출된다', async () => {
    const r = await t.upload(bid, path.basename(RFP_PDF), fs.readFileSync(RFP_PDF)); expect(r.status).toBe(200); src = r.body;
    expect(src.pageCount).toBe(27); expect(src.status).toBe('done');
    const all: string[] = []; for (let p = 1; p <= 27; p++) all.push((await t.call('GET', `/bids/${bid}/sources/${src.id}/pages/${p}`)).body.text);
    const text = all.join('\n'); expect(text).toContain('관광일자리센터'); expect(text).toContain('신규사업제안'); expect(text).not.toContain('�');
  });
  it('쪽마다 인쇄면 번호와 PDF 물리 번호가 함께 기록된다(정답표 대조)', async () => {
    // 픽스처 분석의 근거 위치(RFP 원문 대조 완료분) 중 인용문이 있는 5곳 이상을 추출 결과와 맞춘다
    const refs = [...fx.analysis.evalItems, ...fx.analysis.requirements, ...fx.analysis.hotButtons].map((x) => x.rfpRef).filter((x) => x && x.pdfPage && x.printedPage && x.quote) as { pdfPage: number; printedPage: number; quote: string }[];
    let ok = 0; const bad: string[] = [];
    for (const ref of refs.slice(0, 40)) {
      const p = (await t.call('GET', `/bids/${bid}/sources/${src.id}/pages/${ref.pdfPage}`)).body;
      if (p.printed.includes(ref.printedPage)) ok++; else bad.push(`pdf${ref.pdfPage}→인쇄${ref.printedPage} (실제 ${p.printed})`);
    }
    expect(ok, bad.slice(0, 5).join(' / ')).toBeGreaterThanOrEqual(5); expect(ok / Math.min(refs.length, 40)).toBeGreaterThan(0.8);
  });
  it('같은 파일(해시 동일)을 다시 올리면 재추출하지 않는다', async () => {
    const r = await t.upload(bid, 'copy-of-rfp.pdf', fs.readFileSync(RFP_PDF)); expect(r.status).toBe(200);
    expect(fs.readFileSync(path.join(t.root, '.logs', 'server.log'), 'utf8')).toContain('extract cache hit');
    expect(fs.readdirSync(path.join(t.root, 'bids', '추출시험', 'source', '.extract')).filter((f) => f.endsWith('.json') && f !== 'by-name.json').length).toBe(1);
  });
});

describe('추출 상태 보고', () => {
  it('텍스트 없는 쪽은 미추출로 표시하고 다른 값으로 채우지 않는다', async () => {
    const r = await t.upload(bid, 'img.pdf', makePdf(['- 1 -', '', '- 3 -'])); expect(r.body.status).toBe('partial'); expect(r.body.missingPages).toContain(2);
    const p2 = await t.call('GET', `/bids/${bid}/sources/${r.body.id}/pages/2`); expect(p2.body.status).toBe('미추출'); expect(p2.body.text).toBe('(미추출 쪽입니다)');
  });
  it('일부 쪽을 지운 변형본은 빠진 쪽이 보고된다(T01)', async () => {
    const r = await t.upload(bid, 'variant.pdf', makePdf(['- 1 - first', '- 2 - second', '- 4 - fourth', '- 5 - fifth']));
    expect(r.body.status).toBe('partial'); expect(r.body.missingPages).toContain(3); expect(r.body.note).toContain('3');
  });
  it('HWP는 추출하지 않고 PDF 변환본이 필요하다고 알린다', async () => {
    const r = await t.upload(bid, '제안요청서.hwp', Buffer.from('HWP Document File')); expect(r.status).toBe(200); expect(r.body.status).toBe('failed'); expect(r.body.note).toContain('PDF');
  });
  it('허용 형식 밖·크기 초과·빈 파일은 거부', async () => {
    expect((await t.upload(bid, 'a.exe', Buffer.from('MZ'))).status).toBe(400);
    expect((await t.upload(bid, 'a.pdf', Buffer.alloc(30 * 1024 * 1024 + 1, 1))).status).toBe(400);
    expect((await t.upload(bid, 'e.pdf', Buffer.alloc(0))).status).toBe(400);
  });
  it('같은 이름 파일은 덮어쓰지 않고 새 판으로 저장한다', async () => {
    const a = makePdf(['- 1 - AAA']); const b2 = makePdf(['- 1 - BBB']);
    const r1 = await t.upload(bid, 'same.pdf', a); const r2 = await t.upload(bid, 'same.pdf', b2);
    expect(r1.body.fileName).toBe('same.pdf'); expect(r2.body.fileName).not.toBe('same.pdf'); expect(r2.body.note).toContain('새 판');
    expect(fs.readFileSync(path.join(t.root, 'bids', '추출시험', 'source', 'same.pdf')).equals(a)).toBe(true);
  });
  it('DOCX·PPTX 텍스트 추출, 이미지 슬라이드는 미추출', async () => {
    const doc = new Document({ sections: [{ children: [new Paragraph({ children: [new TextRun('관광일자리센터 제안서 본문')] })] }] });
    const d = await t.upload(bid, 'a.docx', Buffer.from(await Packer.toBuffer(doc))); expect(d.body.status).toBe('done');
    expect((await t.call('GET', `/bids/${bid}/sources/${d.body.id}/pages/1`)).body.text).toContain('관광일자리센터');
    const pp = new PptxGenJS(); pp.addSlide().addText('첫 슬라이드 텍스트', { x: 1, y: 1, w: 5, h: 1 }); pp.addSlide();
    const p = await t.upload(bid, 'a.pptx', Buffer.from((await pp.write({ outputType: 'nodebuffer' })) as Buffer)); expect(p.body.status).toBe('partial'); expect(p.body.missingPages).toEqual([2]);
  });
  it('업로드한 원본은 읽기 전용으로 보존된다', () => {
    const f = path.join(t.root, 'bids', '추출시험', 'source', 'same.pdf'); expect(() => fs.writeFileSync(f, 'x')).toThrow();
  });
});
