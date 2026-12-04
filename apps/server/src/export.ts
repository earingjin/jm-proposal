// 출력 (BE-15): PPTX(A4 가로)·DOCX(A4 세로)·조견표·발표 원고. 본문만 넣고 내부 메모는 넣지 않는다.
import PptxGenJS from 'pptxgenjs';
import { AlignmentType, Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType, ShadingType, PageOrientation } from 'docx';
import { buildCrosswalk, findInternalPhrases, findUnmaskedNames } from '@jm/shared';
import type { ExportKind } from '@jm/shared';
import type { BidDB } from './store';
import { orderedPages, requirementsWithPages, settingsOf } from './logic';

const FONT = 'Pretendard'; const PRIMARY = '1F3B8F'; const GRAY = '6B7280';
export interface BuiltFile { data: Buffer; ext: string; mime: string }

export interface ExportCheck { masked: { pageId: string; name: string; line: number }[]; internal: { pageId: string; text: string; line: number }[] }
/** 출력 전 검사: 마스킹되지 않은 성명, 본문에 남은 내부 문구 (BE-17) */
export function checkBeforeExport(b: BidDB): ExportCheck {
  const names = settingsOf(b).maskNames; const out: ExportCheck = { masked: [], internal: [] };
  for (const p of b.pages) {
    for (const h of findUnmaskedNames(`${p.head}\n${p.content}`, names)) out.masked.push({ pageId: p.id, name: h.name, line: h.line });
    for (const h of findInternalPhrases(`${p.head}\n${p.content}`)) out.internal.push({ pageId: p.id, text: h.text, line: h.line });
  }
  return out;
}

const crosswalkRows = (b: BidDB) => {
  const cw = buildCrosswalk(b.analysis?.evalItems ?? [], requirementsWithPages(b), b.pages);
  return { cw, rows: cw.evalRows.map((r) => [r.evalItemId, r.name, String(r.points), r.pageIds.join(', ') || '-']) };
};
const title = (b: BidDB, review: boolean) => `${b.bid.name}${review ? ' (검토용)' : ''}`;

export async function buildPptx(b: BidDB, review: boolean): Promise<BuiltFile> {
  const pres = new PptxGenJS();
  pres.defineLayout({ name: 'A4L', width: 11.69, height: 8.27 }); pres.layout = 'A4L';
  pres.title = title(b, review);
  const cover = pres.addSlide();
  cover.addText(b.bid.name, { x: 0.8, y: 2.4, w: 10, h: 1.4, fontFace: FONT, fontSize: 30, bold: true, color: PRIMARY });
  cover.addText(`${b.bid.client} · 제출용 제안서`, { x: 0.8, y: 3.9, w: 10, h: 0.5, fontFace: FONT, fontSize: 16, color: GRAY });
  const ver = Object.values(Object.fromEntries(b.pages.map((p) => [p.id, p.version]))).reduce((a, c) => a + c, 0);
  cover.addText(`${review ? '【검토용】 ' : ''}판 ${ver} · ${new Date().toISOString().slice(0, 10)}`, { x: 0.8, y: 4.6, w: 10, h: 0.4, fontFace: FONT, fontSize: 12, color: review ? 'EF4444' : GRAY });
  const { rows } = crosswalkRows(b);
  const cw = pres.addSlide();
  cw.addText('평가항목 ↔ 페이지 조견표', { x: 0.6, y: 0.4, w: 10, h: 0.6, fontFace: FONT, fontSize: 22, bold: true, color: PRIMARY });
  const head = ['평가항목', '이름', '배점', '대응 페이지'].map((t) => ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: PRIMARY }, fontFace: FONT, fontSize: 12 } }));
  cw.addTable([head, ...rows.map((r) => r.map((t) => ({ text: t, options: { fontFace: FONT, fontSize: 11 } })))], { x: 0.6, y: 1.2, w: 10.4, colW: [1.4, 5, 1, 3], border: { type: 'solid', color: 'D1D5DB', pt: 0.5 } });
  for (const p of orderedPages(b)) {
    const s = pres.addSlide();
    s.addText(p.head || p.title, { x: 0.6, y: 0.4, w: 10.4, h: 0.9, fontFace: FONT, fontSize: 20, bold: true, color: PRIMARY, valign: 'top' });
    s.addText(`${p.id} · ${p.title}`, { x: 0.6, y: 1.3, w: 10.4, h: 0.3, fontFace: FONT, fontSize: 10, color: GRAY });
    const len = p.content.length; const size = len > 1000 ? 9 : len > 700 ? 10 : len > 450 ? 12 : 14;
    s.addText(p.content.split('\n').map((t) => ({ text: t, options: { breakLine: true } })), { x: 0.6, y: 1.8, w: 10.4, h: 5.9, fontFace: FONT, fontSize: size, color: '111827', valign: 'top', paraSpaceAfter: 6, fit: 'shrink' });
  }
  const data = (await pres.write({ outputType: 'nodebuffer' })) as Buffer;
  return { data: Buffer.from(data), ext: 'pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
}

const P = (text: string, o: { bold?: boolean; size?: number; color?: string; heading?: (typeof HeadingLevel)[keyof typeof HeadingLevel] } = {}) =>
  new Paragraph({ heading: o.heading, spacing: { after: 120 }, children: [new TextRun({ text, bold: o.bold, size: (o.size ?? 11) * 2, color: o.color, font: FONT })] });
const cell = (t: string, head = false) => new TableCell({ shading: head ? { type: ShadingType.CLEAR, fill: PRIMARY, color: 'auto' } : undefined, children: [new Paragraph({ children: [new TextRun({ text: t, bold: head, color: head ? 'FFFFFF' : undefined, font: FONT, size: 20 })] })] });

export async function buildDocx(b: BidDB, review: boolean): Promise<BuiltFile> {
  const { rows } = crosswalkRows(b);
  const body: (Paragraph | Table)[] = [
    P(title(b, review), { bold: true, size: 20, color: PRIMARY }), P(b.bid.client, { color: GRAY }),
    P('평가항목 ↔ 페이지 조견표', { bold: true, size: 14, color: PRIMARY }),
    new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ children: ['평가항목', '이름', '배점', '대응 페이지'].map((t) => cell(t, true)) }), ...rows.map((r) => new TableRow({ children: r.map((t) => cell(t)) }))] }),
  ];
  for (const p of orderedPages(b)) { body.push(P(p.head || p.title, { bold: true, size: 14, color: PRIMARY, heading: HeadingLevel.HEADING_2 })); for (const ln of p.content.split('\n')) body.push(P(ln)); }
  const doc = new Document({ title: title(b, review), sections: [{ properties: { page: { size: { width: 11906, height: 16838, orientation: PageOrientation.PORTRAIT } } }, children: body }] });
  return { data: Buffer.from(await Packer.toBuffer(doc)), ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
}

export async function buildScript(b: BidDB, review: boolean): Promise<BuiltFile> {
  const r = b.rehearsal; const ch: Paragraph[] = [P(`${title(b, review)} — 발표 원고`, { bold: true, size: 18, color: PRIMARY })];
  if (!r) ch.push(P('리허설 원고가 아직 없습니다.')); else {
    ch.push(P(`제한 시간 ${r.limitMinutes}분 · 원고 합계 ${r.script.reduce((s, x) => s + x.minutes, 0)}분`, { color: GRAY }));
    for (const s of r.script) { ch.push(P(`${s.pageId} (${s.minutes}분)`, { bold: true, color: PRIMARY })); ch.push(P(s.text)); }
    ch.push(P('예상 질의응답', { bold: true, size: 14, color: PRIMARY }));
    for (const q of r.qa) { ch.push(P(`Q. ${q.q}`, { bold: true })); ch.push(P(`A. ${q.a}`)); }
  }
  const doc = new Document({ sections: [{ children: ch }] });
  return { data: Buffer.from(await Packer.toBuffer(doc)), ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
}

export function buildCrosswalkFile(b: BidDB): BuiltFile {
  const { cw, rows } = crosswalkRows(b);
  const esc = (t: string) => `"${t.replace(/"/g, '""')}"`;
  const lines = [['평가항목', '이름', '배점', '대응 페이지'], ...rows, [], ['요구 id', '요구', '구분', '대응 페이지']];
  for (const r of cw.reqRows) lines.push([r.reqId, r.text, r.level, r.pageIds.join(', ') || '누락']);
  return { data: Buffer.from('﻿' + lines.map((l) => l.map(esc).join(',')).join('\r\n'), 'utf8'), ext: 'csv', mime: 'text/csv; charset=utf-8' };
}

export async function buildExport(kind: ExportKind, b: BidDB, review: boolean): Promise<BuiltFile> {
  if (kind === 'pptx') return buildPptx(b, review);
  if (kind === 'docx') return buildDocx(b, review);
  if (kind === 'script') return buildScript(b, review);
  return buildCrosswalkFile(b);
}
