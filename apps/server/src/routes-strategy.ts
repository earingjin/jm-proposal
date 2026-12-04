// 9.5 전략 (BE-06, BE-07)
import { checkBudget, themeAllPass, themeComplete } from '@jm/shared';
import type { MatrixCell, NewProgramsDoc, WinTheme } from '@jm/shared';
import { bad, check } from './http';
import { now } from './store';
import { computeFit, isExcluded, settingsOf, usableCard, verifyTheme } from './logic';
import type { RouteEnv } from './routes';

export function registerStrategyRoutes({ r, s, bidOf, open, touch, need }: RouteEnv) {
  r.get('/bids/:bidId/fit', ({ params }) => computeFit(s, bidOf(params.bidId)));
  r.get('/bids/:bidId/matrix', ({ params }) => bidOf(params.bidId).matrix);
  r.put('/bids/:bidId/matrix', ({ params, body }) => {
    const b = open(bidOf(params.bidId)); need(b.matrix, '매트릭스');
    if (!Array.isArray(body)) throw bad('매트릭스는 배열이어야 합니다');
    const cells = body as MatrixCell[];
    for (const c of cells) for (const id of c.cardIds ?? []) {
      const card = s.cards.find((x) => x.id === id); if (!card) throw bad(`카드 ${id}를 찾을 수 없습니다`);
      if (card.status === 'banned') throw bad(`사용 금지 카드(${id})는 연결할 수 없습니다`);
      if (isExcluded(b, id)) throw bad(`G2에서 제외한 카드(${id})는 연결할 수 없습니다`);
    }
    b.matrix = cells.map((c) => ({ ...c, source: 'human' as const })); touch(b); return b.matrix;
  });
  r.get('/bids/:bidId/win-themes', ({ params }) => bidOf(params.bidId).themes);
  r.put('/bids/:bidId/win-themes', ({ params, body }) => {
    const b = open(bidOf(params.bidId)); const old = need(b.themes, '승부 테마');
    if (!Array.isArray(body)) throw bad('승부 테마는 배열이어야 합니다');
    const next = (body as WinTheme[]).map((t) => ({ ...t, checks: verifyTheme(t, s.cards) })); // 차별화 4문항은 서버가 다시 판정한다
    const sel = next.filter((t) => t.selected);
    if (sel.length > 3) throw bad('승부 테마는 3개까지만 선택할 수 있습니다');
    for (const t of sel) {
      if ([t.how, t.evidence, t.benefit].some((v) => v.trim() === '확인 필요')) throw bad(`테마 ${t.id}: 「확인 필요」로 남은 칸이 있어 선택할 수 없습니다`);
      if (!themeComplete(t).complete) throw bad(`테마 ${t.id}: 5칸이 모두 차야 선택할 수 있습니다 (빈 칸: ${themeComplete(t).missing.join(', ')})`);
      if (!themeAllPass(t)) throw bad(`테마 ${t.id}: 차별화 검증 4문항을 모두 통과해야 선택할 수 있습니다 (${t.checks.filter((c) => c.result === 'fail').map((c) => c.label).join(' / ')})`);
    }
    for (const t of next) for (const id of t.cardIds) { const c = s.cards.find((x) => x.id === id); if (c && !usableCard(b, c)) throw bad(`테마 ${t.id}: 사용할 수 없는 카드(${id})입니다`); }
    const strip = (t: WinTheme) => JSON.stringify({ ...t, source: 0, updatedAt: 0, updatedBy: 0 });
    const changed = JSON.stringify(old.map(strip)) !== JSON.stringify(next.map(strip));
    b.themes = next.map((t) => { const o = old.find((x) => x.id === t.id); return { ...t, source: o && strip(o) === strip(t) ? o.source : ('human' as const), updatedAt: now() }; });
    if (changed && b.decisions.current.G3 && !b.decisions.recheck.includes('G3')) b.decisions.recheck.push('G3');
    touch(b); return b.themes;
  });
  r.get('/bids/:bidId/new-programs', ({ params }) => bidOf(params.bidId).programs);
  r.put('/bids/:bidId/new-programs', ({ params, body }) => {
    const b = open(bidOf(params.bidId)); const old = need(b.programs, '신규사업');
    check(body, { programs: 'array', ops: 'object' });
    const next = body as NewProgramsDoc; const sum = (d: NewProgramsDoc) => JSON.stringify([d.programs.map((p) => p.budget), d.ops]);
    const changed = sum(old) !== sum(next);
    b.programs = { ...next, limit: settingsOf(b).newProgramBudgetLimit, programs: next.programs.map((p) => ({ ...p, source: 'human' as const })) };
    if (changed && b.decisions.current.G4 && !b.decisions.recheck.includes('G4')) b.decisions.recheck.push('G4');
    touch(b); return b.programs;
  });
  r.post('/bids/:bidId/checks/budget', ({ params, body }) => {
    const b = bidOf(params.bidId); const st = settingsOf(b);
    check(body, { items: 'array', limit: 'number?', fixedRatio: 'number?', staffCount: 'number?', nonResidentHours: 'number?' });
    const ops = b.programs?.ops;
    return checkBudget({ items: body.items, limit: body.limit ?? st.newProgramBudgetLimit, fixedRatio: body.fixedRatio ?? ops?.fixedRatio, fixedRatioCap: st.fixedRatioCap, staffCount: body.staffCount ?? ops?.staffCount, minStaff: st.minStaff, nonResidentHours: body.nonResidentHours ?? ops?.nonResidentHours, minHours: st.minNonResidentHours });
  });
}
