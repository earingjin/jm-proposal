// e2e 실행기: 시험마다 임시 작업 폴더·임시 포트로 서버(와 화면)를 따로 띄워서 실행하고 끝나면 지운다.
// 사용법: node e2e/run.mjs <smoke|stage5|stage6|stage7> [--real]
//  기본은 목업 API, --real 이면 임시 폴더를 쓰는 실제 백엔드(내장 예시 어댑터)에 연결한다.
// 평소 쓰는 workspace/ 와 개발 서버(5173, 8787)는 건드리지 않는다.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net';

const [script, ...flags] = process.argv.slice(2);
if (!script || !fs.existsSync(new URL(`./${script}.mjs`, import.meta.url))) { console.error('사용법: node e2e/run.mjs <smoke|stage5|stage6|stage7> [--real]'); process.exit(2); }
const real = flags.includes('--real');
const root = path.resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const freePort = () => new Promise((res) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const kids = [];
const run = (cmd, env) => { const c = spawn(cmd, { cwd: root, shell: true, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }); c.out = ''; c.stdout.on('data', (d) => { c.out += d; }); c.stderr.on('data', (d) => { c.out += d; }); kids.push(c); return c; };
const waitFor = async (url, ms = 40000) => { const end = Date.now() + ms; while (Date.now() < end) { try { if ((await fetch(url)).status < 500) return; } catch { /* 아직 안 뜸 */ } await new Promise((r) => setTimeout(r, 300)); } throw new Error(`시작 시간 초과: ${url}`); };
const stopAll = () => { for (const c of kids) if (c.pid) spawnSync('taskkill', ['/PID', String(c.pid), '/T', '/F'], { stdio: 'ignore' }); };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jm-e2e-'));
let code = 1;
try {
  const webPort = await freePort(); const env = { VITE_API_MODE: real ? 'real' : 'mock' };
  if (real) {
    const apiPort = await freePort();
    run('npm run start -w @jm/server', { JM_WORKSPACE: path.join(tmp, 'workspace'), PORT: String(apiPort), JM_AI_ADAPTER: 'fixture', JM_QUIET: '1' });
    await waitFor(`http://127.0.0.1:${apiPort}/api/health`); env.VITE_PROXY_TARGET = `http://127.0.0.1:${apiPort}`;
  }
  const web = run(`npm exec -w @jm/web -- vite --port ${webPort} --strictPort`, env);
  await waitFor(`http://127.0.0.1:${webPort}/`);
  console.log(`[e2e] ${script} (${real ? '실제 API, 임시 폴더 ' + tmp : '목업 API'}) → http://127.0.0.1:${webPort}`);
  const t = spawn(process.execPath, [path.join(root, 'e2e', `${script}.mjs`)], { cwd: root, env: { ...process.env, BASE: `http://127.0.0.1:${webPort}` }, stdio: 'inherit' });
  code = await new Promise((r) => t.on('exit', (c) => r(c ?? 1)));
  void web;
} catch (e) { console.error('[e2e] 실행 실패:', e.message); } finally { stopAll(); await new Promise((r) => setTimeout(r, 500)); fs.rmSync(tmp, { recursive: true, force: true }); }
process.exit(code);
