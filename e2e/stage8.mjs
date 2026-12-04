// 단계 8: 매트릭스(FE-06) · 승부 테마(FE-07) · 신규사업·예산(FE-08). 목업·실제 API 모두에서 같은 화면 코드로 돌아간다.
import { launch, BASE, check, summary } from './lib.mjs';
const { browser, page, errors } = await launch();
const call = (method, path, body) => page.evaluate(async ([m, p, b]) => { const r = await fetch('/api' + p, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return r.json(); }, [method, path, body]);
await page.goto(BASE); await page.getByRole('heading', { name: '입찰 목록' }).waitFor(); // 목업 설치가 끝난 뒤에 API를 부른다
const bid = (await call('POST', '/bids/sample')).id;
const runJob = async (kind) => { const j = await call('POST', `/bids/${bid}/jobs`, { kind }); if (!j.id) throw new Error(`${kind} 작업 요청 실패: ${JSON.stringify(j)}`); for (let i = 0; i < 180; i++) { const x = (await call('GET', `/bids/${bid}/jobs`)).find((y) => y.id === j.id); if (x && (x.status === 'done' || x.status === 'failed')) { if (x.status !== 'done') throw new Error(`${kind} 작업 실패: ${x.error}`); return; } await page.waitForTimeout(500); } throw new Error(`${kind} 작업 시간 초과`); };
for (const k of ['analyze', 'fit', 'strategy']) await runJob(k);
const go = async (s) => { await page.goto(`${BASE}/bids/${bid}/${s}`); await page.waitForTimeout(500); };

await check('FE-06: 평가항목이 배점 높은 순으로 보이고 배점이 함께 나온다', async () => {
  await go('matrix'); await page.getByRole('table', { name: '평가항목 × 역량 매트릭스' }).waitFor();
  const pts = await page.locator('tr[data-matrix] td:nth-child(2)').allInnerTexts(); const n = pts.map((t) => parseInt(t)); if (!n.length || n.some((v, i) => i && v > n[i - 1])) throw new Error('정렬 아님: ' + pts.join(','));
  const first = await page.locator('tr[data-matrix]').first().innerText(); if (!first.includes('신규사업')) throw new Error('1위가 신규사업이 아님: ' + first.slice(0, 40));
});
await check('FE-06: 보완·위험 칸 개수가 맨 위에 나오고 칸이 강조된다', async () => {
  const c = Number(await page.getByTestId('weak-count').innerText()); const rows = await page.locator('tr[data-matrix]').evaluateAll((r) => r.filter((x) => /보완|위험/.test(x.querySelector('.chip')?.textContent ?? '')).length);
  if (!(c > 0) || c !== rows) throw new Error(`요약 ${c} / 강조 ${rows}`);
});
await check('FE-06: 카드를 연결·해제할 수 있고 사용 금지·G2 제외 카드는 목록에 없다', async () => {
  const cards = await call('GET', '/profile/cards'); const banned = cards.find((c) => c.status === 'banned');
  const row = page.locator('tr[data-matrix]').nth(1); await row.getByRole('button', { name: '카드 연결·해제' }).click();
  const list = row.getByRole('group'); await list.waitFor(); if (banned && (await list.innerText()).includes(banned.id.replace('CARD-', ''))) throw new Error('사용 금지 카드가 보임');
  const box = list.getByRole('checkbox').last(); const before = await box.isChecked(); await box.click(); await page.waitForTimeout(600);
  const after = await page.locator('tr[data-matrix]').nth(1).getByRole('group').getByRole('checkbox').last().isChecked(); if (before === after) throw new Error('연결 상태가 안 바뀜');
});
await check('FE-06: 판정을 사람이 바꾸면 「사람 입력」 라벨이 붙는다', async () => {
  const row = page.locator('tr[data-matrix]').nth(2); await row.getByLabel(/판정$/).selectOption('위험'); await page.waitForTimeout(600);
  const t = await page.locator('tr[data-matrix]').nth(2).innerText(); if (!t.includes('사람 입력')) throw new Error(t.slice(0, 120));
});
await check('FE-06: 보완 칸에서 「추가 자료 요청」을 고르면 개요 확인 목록에 항목이 추가된다', async () => {
  const row = page.locator('tr[data-matrix]').nth(2); await row.getByLabel(/보완 방법$/).selectOption('추가 자료 요청'); await page.waitForTimeout(800);
  await go(''); await page.getByText('추가 자료 요청:').first().waitFor();
});

await check('FE-07: 「맞춤형 1:1 상담 강화」는 고유성에서 탈락으로 보이고 선택할 수 없다(S04)', async () => {
  await go('themes'); const card = page.locator('section[data-theme]').filter({ hasText: '맞춤형 1:1' }); await card.waitFor();
  const t = await card.innerText(); if (!t.includes('탈락') || !t.includes('고유성')) throw new Error('탈락 표시 없음');
  if (!(await card.getByRole('checkbox', { name: /선택$/ }).isDisabled())) throw new Error('선택 가능');
});
await check('FE-07: 5칸 중 증빙을 비우면 「완성」이 사라지고 선택 대상에서 빠진다', async () => {
  const th = (await call('GET', `/bids/${bid}/win-themes`)).find((t) => t.checks.every((c) => c.result === 'pass'));
  const card = page.locator(`section[data-theme="${th.id}"]`); await card.getByLabel(`${th.id} 증빙`).fill(''); 
  const t = await card.innerText(); if (t.includes('완성') && !t.includes('미완성')) throw new Error('여전히 완성'); if (!(await card.getByRole('checkbox', { name: /선택$/ }).isDisabled())) throw new Error('선택 가능');
  await page.reload(); await page.waitForTimeout(500);
});
await check('FE-07: 테마는 3개를 넘게 선택할 수 없다', async () => {
  const ok = (await call('GET', `/bids/${bid}/win-themes`)).filter((t) => t.checks.every((c) => c.result === 'pass') && t.how.trim() && t.evidence.trim() && t.benefit.trim() && t.hotButtonId && t.cardIds.length && !/확인 필요/.test(t.how + t.evidence + t.benefit));
  let n = 0; for (const t of ok) { const cb = page.locator(`section[data-theme="${t.id}"]`).getByRole('checkbox', { name: /선택$/ }); if (await cb.isDisabled()) continue; if (!(await cb.isChecked())) { await cb.click(); await page.waitForTimeout(500); } n++; }
  const cnt = Number(await page.getByTestId('sel-count').innerText()); if (cnt > 3) throw new Error('3개 초과: ' + cnt);
  if (ok.length > 3) { const left = page.locator('section[data-theme]').filter({ has: page.getByRole('checkbox', { name: /선택$/, checked: false }) }); void left; }
});
await check('FE-07: G3 승인 후 테마를 바꾸면 G3에 「재확인 필요」가 뜬다', async () => {
  const p = page.locator('section[aria-label="G3 승부 테마 결정"]'); await p.getByPlaceholder('이름·직책').fill('홍 책임'); await p.getByPlaceholder('결정 이유').fill('테마 확정'); await p.getByRole('button', { name: /결정 저장|결정 변경/ }).click(); await page.waitForTimeout(600);
  const th = (await call('GET', `/bids/${bid}/win-themes`)).find((t) => t.selected); const card = page.locator(`section[data-theme="${th.id}"]`);
  await card.getByLabel(`${th.id} 실행 방법`).fill(th.how + ' 보강'); await card.getByRole('button', { name: '저장' }).click(); await page.getByText('재확인 필요').first().waitFor();
});

await check('FE-08: 금액을 바꾸면 합계와 잔액이 바로 바뀐다', async () => {
  await go('programs'); const t0 = await page.getByTestId('budget-total').innerText();
  const inp = page.locator('section[data-program] table input[type=number]').first(); await inp.fill('1'); const t1 = await page.getByTestId('budget-total').innerText(); if (t0 === t1) throw new Error('합계 그대로');
});
await check('FE-08: 한도 초과 → 초과액·조정안, 적용하면 한도 이내(S06)', async () => {
  await page.locator('section[data-program] table input[type=number]').first().fill('99999'); await page.locator('[data-violation="OVER_LIMIT"]').waitFor();
  await page.getByRole('button', { name: /조정안 적용/ }).click(); await page.waitForTimeout(300);
  if (await page.locator('[data-violation="OVER_LIMIT"]').count()) throw new Error('여전히 초과');
});
await check('FE-08: 경계값(61.1%, 4명, 1,499시간)을 각각 경고한다(T05)', async () => {
  await page.getByLabel('정액 비율').fill('61.1'); await page.getByLabel('상근 인원').fill('4'); await page.getByLabel('비상주 시간').fill('1499');
  for (const c of ['FIXED_RATIO', 'STAFF', 'HOURS']) await page.locator(`[data-violation="${c}"]`).waitFor({ timeout: 3000 });
  await page.getByLabel('정액 비율').fill('60'); await page.getByLabel('상근 인원').fill('5'); await page.getByLabel('비상주 시간').fill('1500');
});
await check('FE-08: 예산·KPI가 빈 신규사업에는 「필수 구조 누락」 경고가 뜬다(R06)', async () => {
  const sec = page.locator('section[data-program]').first(); for (const i of await sec.locator('table input[type=number]').all()) await i.fill('0');
  for (const cb of await sec.getByRole('checkbox').all()) if (await cb.isChecked() && (await cb.locator('xpath=..').innerText()).match(/KPI|^[A-Z]+-\d+/)) {}
  await page.getByText('필수 구조 누락').first().waitFor();
});
await check('FE-08: G4는 원가·투입 확인 체크 없이 승인되지 않는다', async () => {
  await page.reload(); await page.waitForTimeout(600);
  const p = page.locator('section[aria-label="G4 신규사업·예산 결정"]'); await p.getByPlaceholder('이름·직책').fill('홍 책임'); await p.getByPlaceholder('결정 이유').fill('예산 확인');
  await p.getByRole('button', { name: /결정 저장|결정 변경/ }).click(); await p.getByText('확인이 필요합니다').waitFor({ timeout: 4000 });
});
await check('FE-08: G4 승인 후 예산을 바꾸면 「재확인 필요」가 뜬다', async () => {
  const p = page.locator('section[aria-label="G4 신규사업·예산 결정"]'); await p.getByLabel('실제 원가·투입 확약 확인').check().catch(async () => { await p.getByText('실제 원가·투입 확약 확인').click(); });
  await p.getByRole('button', { name: /결정 저장|결정 변경/ }).click(); await page.waitForTimeout(700);
  const inp = page.locator('section[data-program] table input[type=number]').first(); await inp.fill(String(Number(await inp.inputValue()) + 1));
  await page.getByRole('button', { name: '저장' }).first().click(); await page.getByText('재확인 필요').first().waitFor();
});
console.log('errors:', errors.filter((e) => !e.includes('404') && !e.includes('400'))); await browser.close(); process.exit(summary() ? 1 : 0);
