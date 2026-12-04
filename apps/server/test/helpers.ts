import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { build } from '../src/main';
import type { AiAdapter } from '../src/ai/types';
import { fixtureAdapter } from '../src/ai/fixture';

export interface TestApp {
  root: string; base: string; app: ReturnType<typeof build>;
  call: (method: string, path: string, body?: unknown) => Promise<{ status: number; body: any }>; // eslint-disable-line @typescript-eslint/no-explicit-any
  upload: (bidId: string, name: string, data: Buffer, kind?: string) => Promise<{ status: number; body: any }>; // eslint-disable-line @typescript-eslint/no-explicit-any
  job: (bidId: string, kind: string, extra?: Record<string, unknown>) => Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  close: () => Promise<void>;
}

export async function start(opt: { adapter?: AiAdapter; timeoutMs?: number; workspace?: string } = {}): Promise<TestApp> {
  const root = opt.workspace ?? fs.mkdtempSync(path.join(os.tmpdir(), 'jm-ws-'));
  const app = build({ workspace: root, adapter: opt.adapter ?? fixtureAdapter, timeoutMs: opt.timeoutMs });
  await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/api`;
  const call = async (method: string, p: string, body?: unknown) => {
    const res = await fetch(base + p, { method, headers: body !== undefined ? { 'content-type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined });
    const text = await res.text(); let b: unknown = text; try { b = JSON.parse(text); } catch { /* 바이너리 */ }
    return { status: res.status, body: b as any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const upload = async (bidId: string, name: string, data: Buffer, kind = 'RFP') => {
    const fd = new FormData(); fd.append('file', new Blob([new Uint8Array(data)]), name); fd.append('kind', kind);
    const res = await fetch(`${base}/bids/${bidId}/sources`, { method: 'POST', body: fd });
    return { status: res.status, body: (await res.json()) as any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const job = async (bidId: string, kind: string, extra: Record<string, unknown> = {}) => {
    const r = await call('POST', `/bids/${bidId}/jobs`, { kind, ...extra });
    if (r.status !== 200) throw new Error(`job ${kind}: ${r.status} ${JSON.stringify(r.body)}`);
    await app.runner.idle(bidId);
    return (await call('GET', `/jobs/${r.body.id}`)).body;
  };
  return { root, base, app, call, upload, job, close: () => new Promise<void>((r) => app.server.close(() => r())) };
}

export const REF1 = path.resolve(__dirname, '..', '..', '..', '..', 'ref1');
export const RFP_PDF = path.join(REF1, '2. 제안요청서(2026 관광일자리센터 및 취업지원서비스 운영 대행).pdf');

/** 시험용 최소 PDF: 쪽마다 텍스트 한 줄(빈 문자열이면 텍스트 없는 쪽). pdftotext가 읽을 수 있는 단순 구조 */
export function makePdf(pages: string[]): Buffer {
  const objs: string[] = []; const kids: string[] = [];
  objs.push('<< /Type /Catalog /Pages 2 0 R >>'); objs.push('');
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  pages.forEach((t, i) => {
    const pageNo = 4 + i * 2, contentNo = pageNo + 1; kids.push(`${pageNo} 0 R`);
    const stream = t ? `BT /F1 14 Tf 72 700 Td (${t.replace(/[()]/g, '')}) Tj ET` : '';
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentNo} 0 R >>`);
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`;
  let out = '%PDF-1.4\n'; const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
