// 경량 HTTP 계층: 라우터, 공통 오류 형식, 요청 검증, 본문 없는 로그 (BE-00).
import http from 'node:http';
import { Readable } from 'node:stream';
import { validateFields, type FieldSpec } from '@jm/shared';
import { log } from './log';

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
}
export const bad = (message: string, fields?: Record<string, string>) => new HttpError(400, 'VALIDATION', message, fields ? { fields } : undefined);
export const notFound = (what: string) => new HttpError(404, 'NOT_FOUND', `${what}을(를) 찾을 수 없습니다`);
export const conflict = (code: string, message: string, details?: unknown) => new HttpError(409, code, message, details);

export interface Ctx { params: Record<string, string>; body: any; query: URLSearchParams; form?: FormData; res: http.ServerResponse } // eslint-disable-line @typescript-eslint/no-explicit-any
export type FileReply = { file: { name: string; mime: string; data: Buffer } };
export type Handler = (c: Ctx) => unknown | Promise<unknown>;
export interface Route { method: string; path: string; re: RegExp; keys: string[]; h: Handler }

export class Router {
  routes: Route[] = [];
  add(method: string, path: string, h: Handler) {
    const keys: string[] = [];
    const re = new RegExp('^' + path.replace(/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    this.routes.push({ method, path, re, keys, h });
  }
  get = (p: string, h: Handler) => this.add('GET', p, h);
  post = (p: string, h: Handler) => this.add('POST', p, h);
  put = (p: string, h: Handler) => this.add('PUT', p, h);
  patch = (p: string, h: Handler) => this.add('PATCH', p, h);
  del = (p: string, h: Handler) => this.add('DELETE', p, h);
  match(method: string, path: string) {
    for (const r of this.routes) {
      if (r.method !== method) continue;
      const m = r.re.exec(path);
      if (m) return { r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
    }
    return null;
  }
}

/** 요청 본문을 공유 패키지 형식으로 검증하고, 틀리면 400 + 필드별 오류 */
export function check(body: unknown, spec: Record<string, FieldSpec>, message = '입력값을 확인하세요') {
  const f = validateFields(body, spec);
  if (Object.keys(f).length) throw bad(message, f);
}

const MAX_JSON = 5 * 1024 * 1024;
export const MAX_UPLOAD = 30 * 1024 * 1024;

async function readBuffer(req: http.IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = []; let n = 0;
  for await (const c of req) { n += (c as Buffer).length; if (n > limit) throw new HttpError(413, 'TOO_LARGE', `요청이 너무 큽니다(최대 ${Math.round(limit / 1048576)}MB)`); chunks.push(c as Buffer); }
  return Buffer.concat(chunks);
}

const send = (res: http.ServerResponse, status: number, data: unknown) => {
  const body = JSON.stringify(data ?? null);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
};

export function createApp(router: Router) {
  return http.createServer(async (req, res) => {
    const t0 = Date.now();
    const method = (req.method ?? 'GET').toUpperCase();
    let status = 500; let route = '-';
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (!url.pathname.startsWith('/api/')) throw new HttpError(404, 'NOT_FOUND', `알 수 없는 경로: ${url.pathname}`);
      const path = url.pathname.slice(4).replace(/\/+$/, '') || '/';
      const m = router.match(method, path);
      if (!m) {
        const other = router.routes.some((r) => r.re.test(path));
        throw other ? new HttpError(405, 'METHOD_NOT_ALLOWED', `허용하지 않는 메서드입니다: ${method} ${path}`) : new HttpError(404, 'NOT_FOUND', `알 수 없는 API: ${method} ${path}`);
      }
      route = `${method} ${m.r.path}`;
      let body: unknown = {}; let form: FormData | undefined;
      if (method !== 'GET' && method !== 'DELETE') {
        const ct = String(req.headers['content-type'] ?? '');
        if (ct.startsWith('multipart/form-data')) {
          const buf = await readBuffer(req, MAX_UPLOAD + 1024 * 1024);
          try { form = await new Request('http://x/', { method: 'POST', headers: { 'content-type': ct }, body: Readable.toWeb(Readable.from(buf)) as unknown as BodyInit, duplex: 'half' } as RequestInit).formData(); }
          catch { throw bad('멀티파트 본문을 읽을 수 없습니다'); }
        } else {
          const buf = await readBuffer(req, MAX_JSON);
          if (buf.length) { try { body = JSON.parse(buf.toString('utf8')); } catch { throw bad('JSON 형식이 올바르지 않습니다'); } }
        }
      }
      const out = await m.r.h({ params: m.params, body, query: url.searchParams, form, res });
      if (out && typeof out === 'object' && 'file' in out) {
        const f = (out as FileReply).file; status = 200;
        res.writeHead(200, { 'Content-Type': f.mime, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'Content-Length': f.data.length });
        res.end(f.data);
      } else { status = 200; send(res, 200, out); }
    } catch (e) {
      if (e instanceof HttpError) { status = e.status; send(res, e.status, { code: e.code, message: e.message, ...(e.details !== undefined ? { details: e.details } : {}) }); }
      else { status = 500; log.error('internal', { route, err: (e as Error).message }); send(res, 500, { code: 'INTERNAL', message: '서버 내부 오류가 발생했습니다' }); }
    } finally {
      log.info('req', { route, status, ms: Date.now() - t0 }); // 본문·쿼리는 남기지 않는다
    }
  });
}
