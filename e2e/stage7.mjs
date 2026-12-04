import { launch, BASE, check, summary } from './lib.mjs';
const { browser, page, errors } = await launch();
await page.goto(BASE); await page.getByRole('button', { name: '예시자료로 시작' }).click(); await page.waitForURL(/analysis/);
const bid = page.url().match(/BID-\d+/)[0];
await page.getByRole('button', { name: '분석 실행' }).click(); await page.getByRole('heading', { name: '사업 목적' }).waitFor({ timeout: 10000 });
await page.goto(`${BASE}/bids/${bid}/fit`);
await check('FE-05: 판정 실행 → 6항목', async () => {
  await page.getByRole('button', { name: '적합도 판정 실행' }).click();
  await page.locator('tr[data-fit]').first().waitFor({ timeout: 10000 });
  if ((await page.locator('tr[data-fit]').count()) !== 6) throw new Error('rows');
});
await check('FE-05: 미확인 카드 → 참가자격 「확인 필요」 (S03), 추천 문구', async () => {
  await page.locator('tr[data-fit="qualification"]').getByText('확인 필요').first().waitFor();
  await page.getByText('추천이며 참여 결정은 사람이 합니다').first().waitFor();
  await page.locator('tr[data-fit="qualification"]').getByRole('button').first().click();
  await page.locator('.modal').getByText('CARD-PER-00').first().waitFor(); await page.getByRole('button', { name: '닫기' }).click();
});
await check('FE-05/16: G1 결정자·이유 없으면 저장 안 됨', async () => {
  const p = page.locator('section[aria-label="G1 입찰 참여 결정"]');
  await p.getByRole('button', { name: '결정 저장' }).click();
  await p.getByText('이유를 입력하세요').waitFor();
  if (!(await page.getByText('사내 공식 결재를 대신하지 않습니다').count())) throw new Error('문구');
});
await check('FE-05: G1 보류 → 이력 쌓임, 보류여도 작업 버튼 동작', async () => {
  const p = page.locator('section[aria-label="G1 입찰 참여 결정"]');
  await p.getByRole('combobox').selectOption('보류'); await p.getByPlaceholder('이름·직책').fill('홍 사업책임자'); await p.getByPlaceholder('결정 이유').fill('자격 카드 확인 후 재판단');
  await p.getByRole('button', { name: '결정 저장' }).click();
  await p.locator('.chip.warning', { hasText: '보류' }).waitFor();
  await page.getByText('4단계 「제출 승인」만 막힙니다').waitFor();
  if (await page.getByRole('button', { name: '다시 판정' }).isDisabled()) throw new Error('작업 버튼 막힘');
});
await check('FE-05: G2 카드 제외 일괄 처리', async () => {
  const row = page.locator('tr[data-g2]').last(); const cid = await row.getAttribute('data-g2');
  await row.getByRole('checkbox').check();
  await page.getByRole('button', { name: '선택 제외' }).click();
  const p = page.locator('section[aria-label="G2 회사 근거 사용 결정"]');
  await p.getByPlaceholder('이름·직책').fill('김 대표'); await p.getByPlaceholder('결정 이유').fill('시범 근거 제외');
  await p.getByRole('button', { name: '결정 저장' }).click();
  await p.locator('.chip.success', { hasText: '승인' }).waitFor();
  await page.locator('tr[data-g2="'+cid+'"]').getByText('제외').waitFor();
});
await check('FE-05: 결정 이력이 개요에 남음', async () => {
  await page.goto(`${BASE}/bids/${bid}`);
  await page.getByRole('heading', { name: '결정 이력' }).waitFor();
  const rows = await page.locator('section:has(h2:text("결정 이력")) tbody tr').count(); if (rows < 2) throw new Error('rows ' + rows);
});
await check('FE-02→05: 메모 저장 → 경쟁 상황 반영', async () => {
  await page.goto(`${BASE}/bids/${bid}/sources`);
  await page.getByLabel('담당자 메모').fill('현 수행기관은 A사'); await page.getByRole('button', { name: '메모 저장' }).click(); await page.getByText('저장했습니다').waitFor();
  await page.goto(`${BASE}/bids/${bid}/fit`);
  await page.locator('tr[data-fit="competition"]').getByText('현 수행기관은 A사').waitFor();
});
await check('FE-05: 카드를 확인됨으로 바꾸면 자격 「충족」', async () => {
  await page.goto(BASE + '/profile'); await page.locator('tr[data-card="CARD-PER-001"]').getByRole('button', { name: '상세' }).click();
  await page.getByLabel('상태 선택').selectOption('confirmed'); await page.getByLabel('확인자').fill('담당'); await page.getByLabel('확인일').fill('2026-12-04'); await page.getByLabel('증빙 위치').fill('실적증명서');
  await page.getByRole('button', { name: '상태 저장' }).click(); await page.locator('.modal').getByText('확인됨').first().waitFor();
  await page.goto(`${BASE}/bids/${bid}/fit`);
  await page.waitForFunction(() => (document.querySelector('tr[data-fit="qualification"]')?.textContent ?? '').includes('확인됨 카드로 실적 요건'), null, { timeout: 8000 });
});
console.log('errors:', errors.filter((e) => !e.includes('404')));
await browser.close(); process.exit(summary() ? 1 : 0);
