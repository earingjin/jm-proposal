// 파생 값 계산: 규칙 검사(BE-10), 종료 기준(BE-12), 적합도 보정(BE-06), 개요(FE-17). 정답이 정해진 계산은 공유 패키지 함수를 그대로 쓴다.
import {
  buildCrosswalk, checkBudget, countPages, exitCriteria, findDefiniteClaims, findForbiddenPhrases, findInternalPhrases,
  findUncoveredRequirements, findUnmaskedNames, gradeRank, highScoreIds, nextAction, pageStatus, isStale, themeComplete, themeAllPass, programStructure,
} from '@jm/shared';
import type {
  AttentionItem, BidOverview, BidSettings, CapabilityCard, ExitCriteriaResponse, Fit, Page, Requirement, ReviewRound, RuleViolation, StageStatus, WinTheme, MockEvalRow,
} from '@jm/shared';
import type { BidDB, Store } from './store';
import { clone } from './store';

export const orderedPages = (b: BidDB): Page[] => {
  const ord = b.outline?.entries.map((e) => e.id) ?? [];
  return [...b.pages].sort((a, c) => (ord.indexOf(a.id) + 1 || 999) - (ord.indexOf(c.id) + 1 || 999) || a.id.localeCompare(c.id));
};
export const requirementsWithPages = (b: BidDB): Requirement[] =>
  (b.analysis?.requirements ?? []).map((r) => ({ ...r, pageIds: b.pages.filter((p) => p.reqIds.includes(r.id)).map((p) => p.id) }));
export const isExcluded = (b: BidDB, id: string) => b.decisions.excludedCardIds.includes(id);
export const usableCard = (b: BidDB, c: CapabilityCard) => c.status !== 'banned' && !isExcluded(b, c.id);
/** 규칙 기준값: RFP 분석 결과(analysis.rules)가 입찰 설정보다 우선한다 */
export const settingsOf = (b: BidDB): BidSettings => ({ ...b.bid.settings, ...(b.analysis?.rules ? Object.fromEntries(Object.entries(b.analysis.rules).filter(([k]) => ['bodyPageLimit', 'excludePenalty', 'newProgramBudgetLimit', 'fixedRatioCap', 'minStaff', 'minNonResidentHours', 'presentationMinutes', 'cutoffScore', 'maskNames'].includes(k))) : {}) });

// ---------- 규칙 검사 ----------
export function runRuleChecks(b: BidDB): RuleViolation[] {
  const out: RuleViolation[] = [];
  const s = settingsOf(b); const rules = b.analysis?.rules ?? {};
  const push = (group: RuleViolation['group'], message: string, severity: RuleViolation['severity'], extra: Partial<RuleViolation> = {}) => out.push({ id: '', group, message, severity, ...extra });
  if (b.outline) {
    const c = countPages(b.outline, s.bodyPageLimit, s.excludePenalty);
    if (c.over > 0) push('분량', `본문 ${c.body}쪽이 상한 ${c.limit}쪽을 ${c.over}쪽 넘습니다 (감점 ${c.overPenalty}점)`, '높음', { expected: `${c.limit}쪽 이하`, actual: `${c.body}쪽` });
  }
  if (b.programs) {
    const p = b.programs;
    const r = checkBudget({ items: p.programs.flatMap((x) => x.budget), limit: p.limit, fixedRatio: p.ops.fixedRatio, fixedRatioCap: s.fixedRatioCap, staffCount: p.ops.staffCount, minStaff: s.minStaff, nonResidentHours: p.ops.nonResidentHours, minHours: s.minNonResidentHours });
    const budgetPage = b.pages.find((x) => x.title.includes('예산과 KPI'))?.id;
    for (const v of r.violations) {
      if (v.code === 'STAFF' || v.code === 'HOURS') push('인력', v.message, '높음');
      else push('예산', v.message, '높음', v.code === 'OVER_LIMIT' ? { pageId: budgetPage, expected: `${p.limit.toLocaleString()}천원 이하`, actual: `${r.total.toLocaleString()}천원` } : {});
    }
  }
  for (const np of b.programs?.programs ?? []) { // R06: 신규사업 구조(예산·KPI 등) 누락
    const miss = programStructure(np); if (miss.length) push('예산', `신규사업 ${np.name || np.id}의 구조가 비어 있습니다: ${miss.join(', ')}`, '높음', { expected: '문제·대상·내용·예산·일정·KPI 등 모두 기재', actual: `누락 ${miss.length}건` });
  }
  const nums = new Map<string, string>();
  for (const p of orderedPages(b)) {
    p.content.split('\n').forEach((ln, i) => {
      const line = i + 1; let m: RegExpExecArray | null;
      if ((m = /상근\s*(?:인력\s*)?(\d+)\s*명/.exec(ln)) && +m[1] < s.minStaff) push('인력', `상근 ${m[1]}명이 최소 ${s.minStaff}명 미만입니다`, '높음', { pageId: p.id, line, expected: `${s.minStaff}명 이상`, actual: `${m[1]}명` });
      if ((m = /비상주[^.\n]*?([\d,]+)\s*시간/.exec(ln)) && +m[1].replace(/,/g, '') < s.minNonResidentHours) push('인력', `비상주 ${m[1]}시간이 최소 ${s.minNonResidentHours}시간 미만입니다`, '높음', { pageId: p.id, line, expected: `${s.minNonResidentHours}시간 이상`, actual: `${m[1]}시간` });
      for (const q of rules.taskQuantities ?? []) {
        const re = new RegExp(`${q.keyword}[^,.\\n]*?(\\d+)\\s*${q.unit ?? '회'}`);
        const mm = re.exec(ln); if (mm && +mm[1] < q.min) push('과업 수량', `${q.label} "${mm[1]}${q.unit ?? '회'}"가 RFP(${q.min}${q.unit ?? '회'} 이상)보다 적습니다`, '높음', { pageId: p.id, line, expected: `${q.min}${q.unit ?? '회'} 이상`, actual: `${mm[1]}${q.unit ?? '회'}` });
      }
      if (rules.kickoffDays && (m = /착수보고[^.\n]*?(\d+)\s*일/.exec(ln)) && +m[1] !== rules.kickoffDays) push('기한', `착수보고 기한 "${m[1]}일 이내"가 RFP(${rules.kickoffDays}일 이내)와 다릅니다`, '낮음', { pageId: p.id, line, expected: `${rules.kickoffDays}일 이내`, actual: `${m[1]}일 이내` });
      if (rules.compareYears && /수요조사|비교/.test(ln)) {
        const mm = /(20\d\d)\s*[·,~]\s*(20\d\d)/.exec(ln);
        if (mm && `${mm[1]}·${mm[2]}` !== rules.compareYears.replace(/\s/g, '')) push('연도', `비교연도 "${mm[1]}·${mm[2]}"가 RFP(${rules.compareYears})와 다릅니다`, '낮음', { pageId: p.id, line, expected: rules.compareYears, actual: `${mm[1]}·${mm[2]}` });
      }
      if (rules.periodYears && /운영|실적/.test(ln) && (m = /(\d+)\s*년간/.exec(ln)) && +m[1] !== rules.periodYears) push('연도', `"${m[1]}년간"이 RFP 실적 기간(${rules.periodYears}개년)과 맞지 않습니다`, '낮음', { pageId: p.id, line, expected: `최근 ${rules.periodYears}개년`, actual: `${m[1]}년간` });
      for (const f of rules.facts ?? []) {
        const mm = new RegExp(f.pattern).exec(ln);
        if (mm && mm[1] !== f.value) push('수치 일치', `${f.label}이(가) RFP(${f.value})와 다릅니다`, '중간', { pageId: p.id, line, expected: f.value, actual: mm[1] });
      }
      const nm = /(20\d\d)\s*년\s*취업자\s*(?:수\s*)?(\d+)\s*명/.exec(ln);
      if (nm) {
        const key = `${nm[1]}취업자`; const prev = nums.get(key);
        if (prev && prev !== nm[2]) push('수치 일치', `${nm[1]}년 취업자 수가 ${prev}명과 ${nm[2]}명으로 다릅니다`, '중간', { pageId: p.id, line, expected: '한 값으로 통일', actual: `${prev}명 ↔ ${nm[2]}명` });
        else nums.set(key, nm[2]);
      }
    });
    for (const h of findForbiddenPhrases(p.content)) push('표현', `금지 표현 "${h.text}"`, '중간', { pageId: p.id, line: h.line, expected: '모호한 표현 금지', actual: h.text });
    for (const h of findUnmaskedNames(p.content, s.maskNames)) push('익명', `마스킹되지 않은 인력 성명 "${h.name}"`, '중간', { pageId: p.id, line: h.line, expected: h.suggestion, actual: h.name });
    for (const h of findInternalPhrases(p.content)) push('문구 혼입', `본문에 "${h.text}" 문구가 있습니다`, '중간', { pageId: p.id, line: h.line, expected: '내부 문구 없음', actual: h.text });
  }
  for (const id of findUncoveredRequirements(requirementsWithPages(b), b.pages)) {
    const r = b.analysis?.requirements.find((x) => x.id === id);
    push('요구 대응', `대응 페이지 없는 필수 요구 ${id}: ${r?.text ?? ''}`, '높음', { expected: '대응 페이지 1개 이상', actual: '없음' });
  }
  // 카드끼리 수치가 충돌하는데 본문이 확정 사용(R05): 연결 카드가 충돌 집합에 속하면 위반
  return out.map((v, i) => ({ ...v, id: `V-${String(i + 1).padStart(2, '0')}` }));
}

export function unconfirmedDefinite(s: Store, b: BidDB) {
  return b.pages.flatMap((p) => findDefiniteClaims(p, s.cards).map((h) => ({ pageId: p.id, ...h })));
}

/** 근거 검증(BE-11): 본문 주장 ↔ 카드 대조. 미확인·관계사 혼입·과거 기준값의 현재화 */
export function evidenceChecks(s: Store, b: BidDB): { pageId: string; text: string }[] {
  const out: { pageId: string; text: string }[] = [];
  const byId = new Map(s.cards.map((c) => [c.id, c]));
  for (const h of unconfirmedDefinite(s, b)) out.push({ pageId: h.pageId, text: `"${h.sentence.slice(0, 40)}…" — 근거 카드 ${h.cardIds.join(', ')} 미확인` });
  for (const p of b.pages) {
    const linked = p.cardIds.map((id) => byId.get(id)).filter(Boolean) as CapabilityCard[];
    for (const c of linked) {
      if (c.entity === '관계사' && !p.content.includes('관계사') && !p.content.includes(c.entityName ?? '\u0000')) out.push({ pageId: p.id, text: `관계사 실적(${c.id}, ${c.entityName ?? '관계사'})이 JM 직접 실적처럼 쓰였을 수 있습니다` });
      const num = c.numbers?.match(/\d[\d,]*/)?.[0];
      if (num && isStale(c.asOf) && p.content.split('\n').some((ln) => ln.includes(num) && /(있습니다|운영합니다|보유합니다|입니다)/.test(ln)))
        out.push({ pageId: p.id, text: `카드 ${c.id}의 값(${num})은 기준일 ${c.asOf}으로 오래되었는데 현재형으로 쓰였습니다` });
    }
  }
  return out;
}

// ---------- 적합도 보정 (BE-06) ----------
export function computeFit(s: Store, b: BidDB): Fit | null {
  if (!b.fit) return null;
  const f = clone(b.fit);
  const q = f.items.find((i) => i.key === 'qualification');
  if (q) {
    const ids = new Set(q.cardIds); // AI가 근거로 든 카드, 없으면 적격·계량 용도 카드
    const cards = s.cards.filter((c) => usableCard(b, c) && (ids.size ? ids.has(c.id) : c.usage === '적격·계량'));
    if (cards.some((c) => c.status === 'confirmed')) { q.result = '충족'; q.explanation = '확인됨 카드로 자격 요건을 뒷받침한다.'; }
    else if (cards.some((c) => c.status === 'unconfirmed')) { q.result = '확인 필요'; q.explanation = '자격 요건의 근거 카드가 모두 미확인이다. 카드를 확인하기 전에는 「충족」으로 쓰지 않는다.'; }
    else { q.result = '미충족'; q.explanation = '사용할 수 있는 근거 카드가 없다.'; }
  }
  const comp = f.items.find((i) => i.key === 'competition');
  if (comp) {
    if (b.memo.text.trim()) { comp.result = '담당자 메모 반영'; comp.explanation = `담당자 메모: ${b.memo.text.trim()}`; }
    else { comp.result = '담당자 입력 필요'; comp.explanation = '담당자 메모가 없다. 현 수행기관과 예상 경쟁사는 담당자 메모만 근거로 쓴다.'; }
  }
  return f;
}

/** 유사실적 집계 (T02): 관계사·3년 경계·1억 미만·오래된 경험을 나눈다. JM 직접 실적만 계량에 합산한다 */
export function similarPerformance(s: Store, b: BidDB | undefined, now = new Date()) {
  const ref = b ? new Date(`${b.bid.rfpYear}-12-31`) : now;
  const amountOf = (c: CapabilityCard): number | null => {
    const t = `${c.numbers ?? ''} ${c.claim}`; let m: RegExpExecArray | null;
    if ((m = /(\d+(?:\.\d+)?)\s*억/.exec(t))) return Math.round(+m[1] * 100000);
    if ((m = /([\d,]+)\s*천원/.exec(t))) return +m[1].replace(/,/g, '');
    if ((m = /([\d,]+)\s*만원/.exec(t))) return Math.round(+m[1].replace(/,/g, '') / 10);
    return null;
  };
  const rows = s.cards.filter((c) => c.type === '수행실적' && c.status !== 'banned' && (!b || usableCard(b, c))).map((c) => {
    const [y, mo] = c.asOf.split('-').map(Number); const age = (ref.getFullYear() - y) * 12 + (ref.getMonth() + 1 - (mo || 1));
    const amt = amountOf(c);
    const bucket = c.entity === '관계사' ? 'related' : c.status !== 'confirmed' ? 'unconfirmed' : age > 36 ? 'old' : amt !== null && amt < 100000 ? 'small' : 'qualified';
    return { cardId: c.id, entity: c.entity, entityName: c.entityName, status: c.status, asOf: c.asOf, amountKRW천: amt, bucket };
  });
  const count = (k: string) => rows.filter((r) => r.bucket === k).length;
  return { qualifiedCount: count('qualified'), related: count('related'), unconfirmed: count('unconfirmed'), old: count('old'), small: count('small'), rows };
}

export const latestRound = (b: BidDB): ReviewRound | null => b.rounds[b.rounds.length - 1] ?? null;

export function exitCriteriaFor(s: Store, b: BidDB): ExitCriteriaResponse {
  const round = latestRound(b);
  const cw = buildCrosswalk(b.analysis?.evalItems ?? [], requirementsWithPages(b), b.pages);
  const nonQuant = b.analysis?.evalItems.filter((e) => !e.quantitative && !e.price).map((e) => e.id) ?? [];
  const grades = nonQuant.map((id) => round?.mockEval.find((m) => m.evalItemId === id)?.grade ?? '미평가');
  const highOpen = b.comments.filter((c) => c.severity === '높음' && c.status === '미처리').length;
  const rehearsalOpen = b.comments.filter((c) => c.source === '리허설' && c.status === '미처리').length;
  const criteria = exitCriteria({
    reqCoveragePct: cw.coveragePct, ruleViolations: round ? runRuleChecks(b).length : 999, nonQuantGrades: round ? grades : [],
    highOpen, unconfirmedDefinite: unconfirmedDefinite(s, b).length, rehearsalOpen,
  });
  if (!round) for (const c of criteria) if (c.id === 'coverage' || c.id === 'grades') { c.passed = false; c.remaining = '검사 실행 전'; }
  return { criteria, allPassed: criteria.every((c) => c.passed), round: round?.round ?? null, unresolvedHigh: highOpen };
}

export const scoreRange = (b: BidDB, evalItemId: string, grade: string) => {
  const g = b.analysis?.evalItems.find((e) => e.id === evalItemId)?.grades.find((x) => x.name === grade);
  return g ? `${g.max}~${g.min}` : '-';
};
export { gradeRank };

// ---------- 승부 테마 검증(S04) ----------
const GENERIC = [/맞춤형\s*(1\s*:\s*1\s*)?(상담|컨설팅)/, /취업\s*지원\s*(서비스\s*)?강화/, /만족도\s*(향상|제고)/, /전문성\s*(강화|확보)/, /체계적\s*(관리|운영)/, /최고\s*수준/, /역량\s*강화/];
/** 차별화 검증 4문항을 규칙으로 다시 판정한다. AI가 통과라고 해도 규칙이 탈락시키면 탈락이다. */
export function verifyTheme(t: WinTheme, cards: CapabilityCard[]): WinTheme['checks'] {
  const generic = GENERIC.some((re) => re.test(t.name) || re.test(t.how));
  const linked = cards.filter((c) => t.cardIds.includes(c.id));
  const old = new Map((t.checks ?? []).map((c) => [c.key, c]));
  const rule = (key: WinTheme['checks'][number]['key'], label: string, ok: boolean, passReason: string, failReason: string) => {
    const prev = old.get(key); const aiOk = !prev || prev.result === 'pass';
    return { key, label, result: ok && aiOk ? 'pass' as const : 'fail' as const, reason: !ok ? failReason : !aiOk ? prev!.reason : prev?.reason || passReason };
  };
  return [
    rule('unique', '고유성: 다른 제안사도 똑같이 쓸 수 있는가', !generic && linked.length > 0, '고유 근거가 있다', generic ? '누구나 쓸 수 있는 일반 표현이다' : '이 테마를 뒷받침하는 JM 고유 카드가 없다'),
    rule('evidence', '근거: 증빙할 수 있는가', linked.length > 0 && !!t.evidence.trim(), '증빙이 있다', '근거 카드나 증빙 설명이 없다'),
    rule('feasible', '실현성: 누가·언제·얼마로 실행하는가', !!t.how.trim() && /\d/.test(t.how), '실행 방법이 구체적이다', '실행 방법에 숫자(시기·규모·예산)가 없다'),
    rule('explain', '설명력: 발주처 이익이 지표로 설명되는가', !!t.benefit.trim() && t.kpiIds.length > 0, 'KPI와 연결된다', '발주처 이익을 KPI로 설명하지 못한다'),
  ];
}
export { themeComplete, themeAllPass };

// ---------- 단계 상태·개요 ----------
export function computeStages(b: BidDB): Record<'1' | '2' | '3' | '4', StageStatus> {
  const cur = b.decisions.current; const rc = b.decisions.recheck;
  const s2done = !!b.analysis && cur.G3?.result === '승인' && cur.G4?.result === '승인' && !rc.includes('G3') && !rc.includes('G4');
  const pages = orderedPages(b);
  const g5ok = b.decisions.g5.submit?.result === '승인' && b.decisions.g5.present?.result === '승인';
  return {
    '1': b.analysis ? 'done' : 'active',
    '2': !b.analysis ? 'waiting' : rc.includes('G3') || rc.includes('G4') ? 'recheck' : s2done ? 'done' : 'active',
    '3': !b.outline ? 'waiting' : pages.length > 0 && pages.every((p) => pageStatus(p).complete) ? 'done' : 'active',
    '4': pages.length === 0 ? 'waiting' : rc.includes('G5') ? 'recheck' : g5ok ? 'done' : 'active',
  };
}

export function overviewOf(s: Store, b: BidDB): BidOverview {
  const stages = computeStages(b);
  const first = (['1', '2', '3', '4'] as const).find((k) => stages[k] !== 'done');
  b.bid.stageStatus = stages; b.bid.stage = (first ? Number(first) : 4) as 1 | 2 | 3 | 4;
  const st = settingsOf(b); const cur = b.decisions.current;
  const risks: AttentionItem[] = [];
  if (b.outline) { const c = countPages(b.outline, st.bodyPageLimit, st.excludePenalty); if (c.over > 0) risks.push({ level: 'risk', text: `분량 초과: 본문 ${c.body}쪽 / 상한 ${c.limit}쪽 (감점 ${c.overPenalty}점)`, route: 'outline' }); }
  const uncovered = findUncoveredRequirements(requirementsWithPages(b), b.pages);
  if (b.pages.length && uncovered.length) risks.push({ level: 'risk', text: `대응 페이지 없는 필수 요구 ${uncovered.length}건 (${uncovered.slice(0, 3).join(', ')}${uncovered.length > 3 ? ' 외' : ''})`, route: 'crosswalk' });
  const unmasked = b.pages.reduce((n, p) => n + findUnmaskedNames(p.content, st.maskNames).length, 0);
  if (unmasked) risks.push({ level: 'risk', text: `마스킹되지 않은 인력 성명 ${unmasked}건`, route: 'editor' });
  if (b.programs) { const t = b.programs.programs.reduce((n, p) => n + p.budget.reduce((m, l) => m + l.amount, 0), 0); if (t > b.programs.limit) risks.push({ level: 'risk', text: `신규사업 예산 ${t.toLocaleString()}천원이 한도 ${b.programs.limit.toLocaleString()}천원 초과`, route: 'programs' }); }
  const supplements: AttentionItem[] = []; const ev = b.analysis?.evalItems ?? [];
  for (const c of b.matrix ?? []) {
    if (c.verdict === '위험') risks.push({ level: 'risk', text: `매트릭스 위험: ${ev.find((e) => e.id === c.evalItemId)?.name} — ${c.note}`, route: 'matrix' });
    if (c.verdict === '보완') supplements.push({ level: 'supplement', text: `보완: ${ev.find((e) => e.id === c.evalItemId)?.name} — ${c.note}${c.supplement ? ` (${c.supplement})` : ''}`, route: 'matrix' });
  }
  for (const n of b.needs) supplements.push({ level: 'supplement', text: `추가 자료 요청: ${n}`, route: 'matrix' });
  const others: AttentionItem[] = [];
  const qIds = new Set(b.fit?.items.find((i) => i.key === 'qualification')?.cardIds ?? []);
  const qualIds = b.fit ? s.cards.filter((c) => qIds.has(c.id) && usableCard(b, c) && c.status === 'unconfirmed').map((c) => c.id) : [];
  const qualUnconfirmed = qualIds.length;
  if (qualUnconfirmed) others.push({ level: 'other', text: `미확인 카드 ${qualUnconfirmed}건(${qualIds.join(', ')})이 자격 판단에 쓰였습니다`, route: `/profile?focus=${qualIds.join(',')}` });
  const df = unconfirmedDefinite(s, b).length;
  if (df) others.push({ level: 'other', text: `미확인 근거에 기댄 확정 표현 ${df}건`, route: 'editor' });
  const incomplete = b.pages.filter((p) => !pageStatus(p).complete);
  if (incomplete.length) others.push({ level: 'other', text: `미완성 페이지 ${incomplete.length}건`, route: 'editor' });
  const highIds = highScoreIds(ev);
  const incompleteHigh = incomplete.filter((p) => p.evalItemId && highIds.includes(p.evalItemId)).length;
  const highOpen = b.comments.filter((c) => c.severity === '높음' && c.status === '미처리').length;
  const undecided: string[] = [...b.decisions.recheck];
  if (b.fit) { if (!cur.G1) undecided.push('G1'); if (!cur.G2) undecided.push('G2'); }
  if (b.themes && !cur.G3) undecided.push('G3');
  if (b.programs && !cur.G4) undecided.push('G4');
  if (b.rounds.length && !b.decisions.g5.submit) undecided.push('G5');
  const next = nextAction({ disqualifyRisks: risks.length, undecided, unconfirmedQualCards: qualUnconfirmed, unconfirmedQualCardIds: qualIds, highOpen, incompleteHighPages: incompleteHigh });
  if (next.kind === 'decision' && b.decisions.recheck.includes(undecided[0] as never)) next.label = `${undecided[0]} 재확인이 필요합니다`;
  if (!b.sources.some((x) => x.kind === 'RFP' && x.status !== 'failed')) { next.kind = 'other'; next.label = 'RFP를 등록하세요'; next.route = 'analysis'; }
  else if (!b.analysis) { next.kind = 'other'; next.label = 'RFP 분석을 실행하세요'; next.route = 'analysis'; }
  else if (next.kind === 'other' && !b.fit) { next.label = '사업 적합도 판정을 실행하세요'; next.route = 'fit'; }
  else if (next.kind === 'other' && !b.themes) { next.label = '전략(매트릭스·승부 테마) 생성을 실행하세요'; next.route = 'matrix'; }
  else if (next.kind === 'other' && !b.outline) { next.label = '목차·분량 설계를 실행하세요'; next.route = 'outline'; }
  else if (next.kind === 'other' && !b.pages.length) { next.label = '초안 생성을 실행하세요'; next.route = 'editor'; }
  else if (next.kind === 'other' && !b.rounds.length) { next.label = '검사 실행(규칙 검사·모의 평가)을 실행하세요'; next.route = 'review'; }
  return { bid: b.bid, next, attention: [...risks, ...supplements, ...others], decisions: b.decisions, recentJobs: [...b.jobs].reverse().slice(0, 6), counts: { highOpen, incompleteHighPages: incompleteHigh, unconfirmedQualCards: qualUnconfirmed } };
}
export type { MockEvalRow };
