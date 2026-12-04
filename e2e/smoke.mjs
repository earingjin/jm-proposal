import { launch, BASE, check, summary } from './lib.mjs';
const { browser, page, errors } = await launch();
await page.goto(BASE);
await check('홈: 빈 상태 + 목업 배지', async () => {
  await page.getByText('아직 입찰이 없습니다').waitFor({ timeout: 5000 });
  const t = await page.getByTestId('mode-badge').innerText(); if (t !== '목업') throw new Error('badge ' + t);
});
await check('예시자료로 시작 → 1단계 화면', async () => {
  await page.getByRole('button', { name: '예시자료로 시작' }).click();
  await page.waitForURL(/\/bids\/BID-\d+\/analysis/, { timeout: 5000 });
});
await page.screenshot({ path: process.env.SHOT ?? 'e2e/smoke-analysis.png' });
await page.goto(BASE + '/'); await page.waitForTimeout(500);
await page.screenshot({ path: 'e2e/smoke-home.png' });
console.log('errors:', errors);
await browser.close(); process.exit(summary() ? 1 : 0);
