// 로그: 경로·상태·시간만 남긴다. RFP 본문·카드 내용·개인정보는 절대 기록하지 않는다 (BE-00).
import fs from 'node:fs';
import path from 'node:path';

let file: string | null = null;
export function initLog(dir: string) { fs.mkdirSync(dir, { recursive: true }); file = path.join(dir, 'server.log'); }
function write(level: string, msg: string, meta?: Record<string, string | number | boolean | undefined>) {
  const line = `${new Date().toISOString()} ${level} ${msg}${meta ? ' ' + JSON.stringify(meta) : ''}\n`;
  if (!process.env.JM_QUIET) process.stderr.write(line);
  if (file) { try { fs.appendFileSync(file, line); } catch { /* 로그 실패는 무시 */ } }
}
export const log = {
  info: (m: string, meta?: Record<string, string | number | boolean | undefined>) => write('INFO', m, meta),
  error: (m: string, meta?: Record<string, string | number | boolean | undefined>) => write('ERROR', m, meta),
};
