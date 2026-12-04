import { launch, BASE, check, summary } from './lib.mjs';
const { browser, page, errors } = await launch();
const sleep = (ms) => page.waitForTimeout(ms);
await page.goto(BASE);
await page.getByRole('button', { name: '예시자료로 시작' }).click();
await page.waitForURL(/analysis/);

await check('FE-02: RFP 없으면 분석 실행 비활성 + 이유', async () => {
  // 새 입찰(자료 없음)
  await page.goto(BASE + '/'); await page.getByRole('button', { name: '새 입찰' }).click();
  await page.getByRole('button', { name: '저장' }).click();
  await page.getByText('저장되지 않았습니다').waitFor();                         // FE-01: 이름·마감일 없으면 저장 안 됨
  await page.getByLabel('입찰 이름 (필수)').fill('테스트 입찰'); await page.getByLabel('마감일 (필수)').fill('2027-01-31');
  await page.getByRole('button', { name: '저장' }).click(); await page.waitForURL(/sources/);
  const btn = page.getByRole('button', { name: '분석 실행' }); await btn.waitFor();
  if (!(await btn.isDisabled())) throw new Error('버튼이 활성');
  await page.getByText('RFP가 등록되지 않았습니다').first().waitFor();
});
await check('FE-02: 허용 안 하는 형식·큰 파일 거부, HWP 안내', async () => {
  const inp = page.getByTestId('file-input');
  await inp.setInputFiles({ name: 'virus.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
  await page.getByText('virus.exe: 허용하지 않는 형식').waitFor();
  await inp.setInputFiles({ name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(31 * 1024 * 1024) });
  await page.getByText('big.pdf:').filter({ hasText: '너무 큽니다' }).waitFor();
  await inp.setInputFiles({ name: 'rfp.hwp', mimeType: 'application/x-hwp', buffer: Buffer.from('x') });
  await page.getByText('PDF 변환본도 함께 올려 주세요').first().waitFor();
});
await check('FE-02: PDF 등록하면 분석 실행 활성, 개인정보 안내 상시 표시', async () => {
  await page.getByText('개인정보·가격 원본·실명 자료를 올리지 마세요').waitFor();
  await page.getByTestId('file-input').setInputFiles({ name: 'rfp.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') });
  await page.getByText('rfp.pdf: 등록했습니다').waitFor();
  await page.waitForFunction(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent==='분석 실행'); return b && !b.disabled; }, null, {timeout:5000});
});

// 예시 입찰로
await page.goto(BASE + '/'); await page.getByRole('link', { name: /2026 관광일자리센터/ }).first().click();
await page.waitForURL(/\/bids\/BID-\d+$/);
const bid = page.url().match(/BID-\d+/)[0];
await page.goto(`${BASE}/bids/${bid}/analysis`);
await check('FE-03: 분석 실행 → 작업 진행 → 결과', async () => {
  await page.getByRole('button', { name: '분석 실행' }).click();
  await page.getByText('실행 중').first().waitFor({ timeout: 4000 });
  await page.getByText('① 사업 목적').or(page.getByRole('heading', { name: '사업 목적' })).first().waitFor({ timeout: 10000 });
});
await check('FE-03: 6영역 순서와 출처 라벨', async () => {
  const heads = await page.locator('section.card h2').allInnerTexts();
  const want = ['사업 목적', '핵심 관심사', '자격·제출', '요구사항 대응표', '배점표', '성과지표'];
  want.forEach((w, i) => { if (!heads[i]?.includes(w)) throw new Error(`순서 ${i}: ${heads[i]}`); });
  if ((await page.getByText('내장 예시', { exact: true }).count()) < 6) throw new Error('출처 라벨 부족');
});
await check('FE-03: 득점 레버 5점, 1·2위, 계량·가격은 확인만', async () => {
  if ((await page.getByTestId('gap-EV-01').innerText()) !== '5점') throw new Error('gap');
  const rows = await page.locator('table[aria-label="득점 레버 순위"] tbody tr').allInnerTexts();
  if (!rows[0].includes('신규사업제안') || !rows[1].includes('사업관리역량')) throw new Error(rows.slice(0, 2).join('|'));
  if (!rows.slice(-2).every((r) => r.includes('확인만'))) throw new Error('확인만');
  await page.getByText('76.5점').first().waitFor();
});
await check('FE-03: 쪽수 표시·원문 인용 펼침, 쪽수 없으면 미추출', async () => {
  await page.locator('#req details summary').first().click();
  await page.locator('#req .quote').first().waitFor();
  if (!(await page.locator('#req').getByText('미추출', { exact: true }).count())) throw new Error('미추출 없음');
  const s = await page.locator('#req details summary').first().innerText(); if (!/인쇄 \d+면 · PDF \d+쪽/.test(s)) throw new Error(s);
});
await check('FE-03: 요구사항 필터 3종', async () => {
  const n0 = await page.getByTestId('req-count').innerText();
  await page.getByLabel('구분 필터').selectOption('우대'); const n1 = await page.getByTestId('req-count').innerText();
  await page.getByLabel('구분 필터').selectOption(''); await page.getByLabel('평가항목 필터').selectOption('EV-01'); const n2 = await page.getByTestId('req-count').innerText();
  await page.getByLabel('평가항목 필터').selectOption(''); await page.getByLabel('대응 페이지 필터').selectOption('none'); const n3 = await page.getByTestId('req-count').innerText();
  if (n0===n1 || n0===n2) throw new Error([n0, n1, n2, n3].join(','));
  await page.getByLabel('대응 페이지 필터').selectOption('has'); if ((await page.getByTestId('req-count').innerText())!=='0건 표시') throw new Error('has 필터');
  await page.getByLabel('대응 페이지 필터').selectOption('');
});
await check('FE-03: 수정 → 사람 입력 → 재분석해도 유지 + 차이 표시', async () => {
  await page.locator('#req tbody tr').first().getByRole('button', { name: '수정' }).click();
  await page.getByLabel('원문 요구').fill('수정한 요구 문장');
  await page.getByRole('button', { name: '저장' }).click();
  await page.locator('#req tbody tr').first().getByText('사람 입력').waitFor({timeout:5000});
  await page.getByRole('button', { name: '다시 분석 실행' }).click(); await sleep(4500);
  await page.getByText('덮어쓰지 않았습니다').waitFor({ timeout: 8000 });
  await page.getByText('수정한 요구 문장').first().waitFor();
});
await check('FE-03: 체크리스트 상태 변경', async () => {
  await page.getByLabel('CL-Q3 충족 상태').selectOption('unmet');
  await page.locator('#check .chip.error').first().waitFor({timeout:5000});
});
await check('FE-01: 새로고침해도 마지막 화면 유지', async () => {
  await page.reload(); await page.getByRole('heading', { name: '사업 목적' }).waitFor();
});
console.log('errors:', errors.filter((e) => !e.includes('404')));
await browser.close(); process.exit(summary() ? 1 : 0);
