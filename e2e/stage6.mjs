import { launch, BASE, check, summary } from './lib.mjs';
const { browser, page, errors } = await launch();
await page.goto(BASE + '/profile');
await page.getByTestId('card-count').waitFor();
await check('FE-04: 30개 카드 + 상태 라벨 3종(색+글자)', async () => {
  await page.locator('tr[data-card]').first().waitFor();
  const n = await page.locator('tr[data-card]').count(); if (n < 20) throw new Error('count ' + n);
  for (const t of ['확인됨', '미확인', '사용 금지']) if (!(await page.locator('td .chip', { hasText: t }).count())) throw new Error(t);
});
await check('FE-04: 관계사 칩, JM 직접 실적만 필터에서 빠짐', async () => {
  const row = page.locator('tr[data-card="CARD-PER-007"]'); await row.getByText('관계사 · 위너스제이엠').waitFor();
  await page.getByLabel('수행 법인 필터').selectOption('JM');
  await page.waitForFunction(() => !document.querySelector('tr[data-card="CARD-PER-007"]'));
  await page.getByLabel('수행 법인 필터').selectOption('');
  await page.locator('tr[data-card="CARD-PER-007"]').waitFor();
});
await check('FE-04: 기준일 12개월 경과 경고, 외부 AI 불가 자물쇠', async () => {
  await page.locator('tr[data-card="CARD-INF-001"]').getByText('현행 확인 필요').waitFor();
  await page.locator('tr[data-card="CARD-PER-006"]').getByText('외부 AI 사용 불가').waitFor();
});
await check('FE-04: 수치 충돌(258↔260) 표시', async () => {
  await page.getByText('수치 충돌').first().waitFor();
});
await check('FE-04: 유형마다 필수 필드가 다름', async () => {
  await page.getByRole('button', { name: '카드 추가' }).click();
  await page.locator('.modal label.field', { hasText: '유형' }).first().locator('select').selectOption('프로그램'); await page.getByText('운영 상태 (필수)').waitFor();
  await page.locator('.modal label.field', { hasText: '유형' }).first().locator('select').selectOption('인력'); await page.getByText('직무·인원 (필수)').waitFor();
  await page.locator('.modal label.field', { hasText: '유형' }).first().locator('select').selectOption('성과'); await page.getByText('지표: 값(산식·기간) (필수)').waitFor();
});
await check('FE-04: 새 카드는 상태 선택 없이 미확인으로 저장', async () => {
  await page.locator('.modal label.field', { hasText: '유형' }).first().locator('select').selectOption('수행실적');
  await page.locator('.modal').getByLabel('주장 문장').fill('테스트 실적 카드'); await page.getByLabel(/기간·기준일/).fill('2026-10'); await page.getByLabel(/금액·성과 수치/).fill('1억');
  await page.getByRole('button', { name: '저장' }).click();
  const row = page.locator('tr[data-card]', { hasText: '테스트 실적 카드' }); await row.waitFor();
  await row.getByText('미확인').waitFor();
});
await check('FE-04: 확인됨 전환은 확인자·확인일·증빙 없으면 거부, 입력하면 성공', async () => {
  await page.locator('tr[data-card]', { hasText: '테스트 실적 카드' }).getByRole('button', { name: '상세' }).click();
  await page.getByLabel('상태 선택').selectOption('confirmed');
  await page.getByRole('button', { name: '상태 저장' }).click();
  await page.getByText('확인자·확인일·증빙 위치가 필요합니다').waitFor();
  await page.getByLabel('확인자').fill('홍길동'); await page.getByLabel('확인일').fill('2026-12-04'); await page.getByLabel('증빙 위치').fill('계약서 1쪽');
  await page.getByRole('button', { name: '상태 저장' }).click();
  await page.locator('.modal .chip.success', { hasText: '확인됨' }).waitFor();
  await page.getByRole('button', { name: '닫기' }).first().click();
});
await check('FE-04: 사업영역 체계 6개', async () => {
  await page.getByRole('tab', { name: '사업영역 체계' }).click();
  await page.waitForFunction(() => document.querySelectorAll('section.card h3').length >= 6);
});
console.log('errors:', errors.filter((e) => !e.includes('404')));
await browser.close(); process.exit(summary() ? 1 : 0);
