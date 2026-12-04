// 자료 추출 (BE-02): PDF(pdftotext, UTF-8)·DOCX·PPTX → 쪽별 텍스트. 인쇄면 쪽수와 PDF 물리 쪽수를 함께 기록한다.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { readZip } from './zip';
import { atomicWrite } from './store';

const exec = promisify(execFile);
export interface ExtractedPage { pdfPage: number; printed: number[]; text: string; status: 'ok' | 'missing'; note?: string }
export interface Extraction { hash: string; kind: 'pdf' | 'docx' | 'pptx'; pageCount: number; pages: ExtractedPage[]; gaps: number[]; twoUp: boolean; extractedAt: string }

export const ALLOWED_EXT = ['pdf', 'docx', 'pptx', 'hwp'];
export const sha256 = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');

export async function toolStatus(): Promise<{ pdftotext: string }> {
  try { const { stdout } = await exec(process.env.JM_PDFTOTEXT ?? 'pdftotext', ['-v'], { windowsHide: true }).catch((e) => ({ stdout: String(e.stderr ?? '') })); return { pdftotext: /pdftotext/i.test(stdout) ? 'ok' : 'unknown' }; }
  catch { return { pdftotext: 'missing' }; }
}

const decodeXml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');

/** 인쇄면 번호: 쪽 아래의 「-3-」 꼴. 2쪽 모아찍기면 한 PDF 쪽에 두 개가 있다. */
function printedNumbers(text: string): number[] {
  const nums: number[] = [];
  for (const m of text.matchAll(/(?:^|\s)[-–]\s*(\d{1,3})\s*[-–](?=\s|$)/g)) nums.push(+m[1]);
  return [...new Set(nums)].sort((a, b) => a - b);
}

async function extractPdf(file: string): Promise<Omit<Extraction, 'hash' | 'extractedAt'>> {
  const { stdout } = await exec(process.env.JM_PDFTOTEXT ?? 'pdftotext', ['-enc', 'UTF-8', file, '-'], { maxBuffer: 256 * 1024 * 1024, encoding: 'utf8', windowsHide: true });
  const raw = stdout.split('\f'); if (raw.length && !raw[raw.length - 1].trim()) raw.pop();
  const pages: ExtractedPage[] = raw.map((t, i) => {
    const text = t.replace(/\r/g, '').trim();
    const printed = printedNumbers(text);
    const garbled = /�/.test(text);
    const empty = text.replace(/[\s\-–\d]/g, '').length < 3;
    return { pdfPage: i + 1, printed, text, status: empty || garbled ? 'missing' : 'ok', note: empty ? '텍스트 없음(이미지 쪽일 수 있음)' : garbled ? '깨진 문자 포함' : undefined } as ExtractedPage;
  });
  const twoUp = pages.filter((p) => p.printed.length >= 2).length > pages.length / 2;
  const maxPrinted = Math.max(0, ...pages.flatMap((p) => p.printed));
  const gaps: number[] = []; let prevMax = 0;
  pages.forEach((p, i) => {
    const d = p.printed;
    if (twoUp) { // 2쪽 모아찍기: 한 PDF 쪽 = 인쇄면 2쪽. 검출된 번호가 있으면 그 쌍을, 없으면 순서로 추정한다(표지·꼬리 쪽)
      const first = d.length ? (d[0] % 2 === 1 ? d[0] : d[0] - 1) : 2 * (i + 1) - 1;
      p.printed = [first, first + 1].filter((n) => n >= 1 && n <= Math.max(maxPrinted, first));
      if (d.length && !d.includes(first + 1) && first + 1 > maxPrinted) p.printed = [first];
    }
    if (d.length) {
      const unit = twoUp ? 2 : 1; const lo = Math.min(...d);
      if (prevMax && lo - prevMax - 1 >= unit) for (let n = prevMax + 1; n < lo; n++) gaps.push(n); // 쪽이 통째로 빠진 곳
      prevMax = Math.max(prevMax, ...d);
    }
  });
  return { kind: 'pdf', pageCount: pages.length, pages, gaps, twoUp };
}

function extractDocx(buf: Buffer): Omit<Extraction, 'hash' | 'extractedAt'> {
  const xml = readZip(buf).get('word/document.xml')?.toString('utf8'); if (!xml) throw new Error('DOCX 본문을 찾을 수 없습니다');
  // 쪽 나눔 기준으로 나눈다(명시적 쪽 나눔·렌더링 쪽 나눔)
  const parts = xml.split(/<w:br [^>]*w:type="page"[^>]*\/>|<w:lastRenderedPageBreak\/>/);
  const para = (x: string) => x.split(/<\/w:p>/).map((p) => decodeXml([...p.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>|<w:tab\/>/g)].map((m) => m[1] ?? '\t').join(''))).filter((l) => l.trim()).join('\n');
  const pages: ExtractedPage[] = parts.map((x, i) => { const text = para(x).trim(); return { pdfPage: i + 1, printed: [i + 1], text, status: text ? 'ok' : 'missing' } as ExtractedPage; }).filter((p) => p.status === 'ok');
  pages.forEach((p, i) => { p.pdfPage = i + 1; p.printed = [i + 1]; });
  return { kind: 'docx', pageCount: pages.length, pages, gaps: [], twoUp: false };
}

function extractPptx(buf: Buffer): Omit<Extraction, 'hash' | 'extractedAt'> {
  const z = readZip(buf);
  const slides = [...z.keys()].filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k)).sort((a, b) => +a.match(/(\d+)\.xml/)![1] - +b.match(/(\d+)\.xml/)![1]);
  const pages: ExtractedPage[] = slides.map((k, i) => {
    const xml = z.get(k)!.toString('utf8');
    const text = xml.split(/<\/a:p>/).map((p) => decodeXml([...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join(''))).filter((l) => l.trim()).join('\n').trim();
    return { pdfPage: i + 1, printed: [i + 1], text, status: text.length >= 3 ? 'ok' : 'missing', note: text.length >= 3 ? undefined : '텍스트 없음(이미지 슬라이드일 수 있음)' } as ExtractedPage;
  });
  return { kind: 'pptx', pageCount: pages.length, pages, gaps: [], twoUp: false };
}

/** 같은 내용(해시 동일)은 다시 추출하지 않고 캐시를 쓴다. 캐시는 source/.extract/<해시>.json */
export async function extractFile(file: string, buf: Buffer, cacheDir: string): Promise<{ ex: Extraction; cached: boolean }> {
  const hash = sha256(buf);
  const cf = path.join(cacheDir, `${hash}.json`);
  if (fs.existsSync(cf)) { try { return { ex: JSON.parse(fs.readFileSync(cf, 'utf8')) as Extraction, cached: true }; } catch { /* 캐시 손상: 다시 추출 */ } }
  const ext = path.extname(file).slice(1).toLowerCase();
  const base = ext === 'pdf' ? await extractPdf(file) : ext === 'docx' ? extractDocx(buf) : ext === 'pptx' ? extractPptx(buf) : null;
  if (!base) throw new Error(`추출할 수 없는 형식: ${ext}`);
  const ex: Extraction = { hash, ...base, extractedAt: new Date().toISOString() };
  atomicWrite(cf, JSON.stringify(ex));
  return { ex, cached: false };
}
