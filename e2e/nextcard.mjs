// 다음 할 일 → 미확인 카드: 어떤 카드인지 보이고, 강조·돌아가기가 되는지 (실제 API 전제: --real)
import { launch, BASE, check, summary } from './lib.mjs';
const { browser, page, errors } = await launch();
const api = async (m, p, b) => (await fetch(`${BASE}/api${p}`, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined })).json();
const bid = (await api('POST', '/bids/sample')).id;
for (const k of ['analyze', 'fit']) { await api('POST', `/bids/${bid}/jobs`, { kind: k }); for (let i = 0; i < 60; i++) { const js = await api('GET', `/bids/${bid}/jobs`); if (js.every((j) => j.status === 'done' || j.status === 'failed')) break; await new Promise((r) => setTimeout(r, 300)); } }
for (const k of ['G1', 'G2']) await api('POST', `/bids/${bid}/decisions`, { kind: k, result: '승인', decider: '시험', reason: '시험' });
let ids = '';
await check('다음 할 일 문구에 미확인 카드 id가 나온다', async () => {
  await page.goto(`${BASE}/bids/${bid}/fit`); const el = page.locator('.next strong'); await el.waitFor();
  const t = await el.innerText(); const m = t.match(/CARD-[A-Z]+-\d+/g); if (!m) throw new Error('카드 id 없음: ' + t); ids = m[0];
});
await check('이동 → 프로파일에서 그 카드가 강조되고 열어서 확인할 수 있다', async () => {
  await page.getByRole('link', { name: '이동' }).click(); await page.waitForURL(/profile/);
  await page.getByText('이 입찰의 자격 판단에 쓰인 미확인 카드').waitFor();
  await page.getByRole('button', { name: '열어서 확인하기' }).first().click(); await page.getByLabel('상태 선택').waitFor();
});
await check('돌아가기로 입찰 화면에 돌아온다', async () => {
  await page.keyboard.press('Escape'); await page.getByRole('button', { name: /닫기|취소/ }).first().click({ timeout: 2000 }).catch(() => {});
  await page.getByRole('link', { name: /입찰로 돌아가기/ }).click(); await page.waitForURL(new RegExp(`${bid}/fit`));
});
console.log('errors:', errors.filter((e) => !e.includes('404'))); await browser.close(); process.exit(summary() ? 1 : 0);
