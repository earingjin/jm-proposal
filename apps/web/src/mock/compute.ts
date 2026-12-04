// 목업의 파생 값 계산. 정답이 정해진 계산은 공유 패키지의 규칙 함수를 그대로 쓴다.
import {
  buildCrosswalk, checkBudget, countPages, exitCriteria, findDefiniteClaims, findForbiddenPhrases, findInternalPhrases,
  findUncoveredRequirements, findUnmaskedNames, gradeRank, highScoreIds, nextAction, pageStatus,
} from '@jm/shared';
import type {
  AttentionItem, BidOverview, CapabilityCard, ExitCriteriaResponse, Fit, Page, Requirement, ReviewRound, RuleViolation, StageStatus, MockEvalRow,
} from '@jm/shared';
import { type BidDB, getDB, fx, clone } from './db';

export const cardsOf = () => getDB().cards;
export function orderedPages(b: BidDB): Page[] {
  const ord = b.outline?.entries.map((e) => e.id) ?? [];
  return [...b.pages].sort((a, c) => (ord.indexOf(a.id) + 1 || 999) - (ord.indexOf(c.id) + 1 || 999) || a.id.localeCompare(c.id));
}
export function requirementsWithPages(b: BidDB): Requirement[] {
  if (!b.analysis) return [];
  return b.analysis.requirements.map((r) => ({ ...r, pageIds: b.pages.filter((p) => p.reqIds.includes(r.id)).map((p) => p.id) }));
}
export const isExcluded = (b: BidDB, id: string) => b.decisions.excludedCardIds.includes(id);
/** AI·전략에 쓸 수 있는 카드: 사용 금지·G2 제외 카드는 뺀다 */
export const usableCard = (b: BidDB, c: CapabilityCard) => c.status !== 'banned' && !isExcluded(b, c.id);

export function pageLines(p: Page): string[] { return p.content.split('\n'); }

export function runRuleChecks(b: BidDB): RuleViolation[] {
  const out: RuleViolation[] = [];
  const s = b.bid.settings;
  const push = (group: RuleViolation['group'], message: string, severity: RuleViolation['severity'], extra: Partial<RuleViolation> = {}) =>
    out.push({ id: `V-${out.length + 1}`, group, message, severity, ...extra });
  if (b.outline) {
    const c = countPages(b.outline, s.bodyPageLimit, s.excludePenalty);
    if (c.over > 0) push('분량', `본문 ${c.body}쪽이 상한 ${c.limit}쪽을 ${c.over}쪽 넘습니다 (감점 ${c.overPenalty}점)`, '높음', { expected: `${c.limit}쪽 이하`, actual: `${c.body}쪽` });
  }
  if (b.programs) {
    const p = b.programs;
    const lines = p.programs.flatMap((x) => x.budget);
    const r = checkBudget({ items: lines, limit: p.limit, fixedRatio: p.ops.fixedRatio, fixedRatioCap: s.fixedRatioCap, staffCount: p.ops.staffCount, minStaff: s.minStaff, nonResidentHours: p.ops.nonResidentHours, minHours: s.minNonResidentHours });
    const budgetPage = b.pages.find((x) => x.title.includes('예산과 KPI'))?.id;
    for (const v of r.violations) {
      if (v.code === 'STAFF' || v.code === 'HOURS') push('인력', v.message, '높음');
      else push('예산', v.message, '높음', v.code === 'OVER_LIMIT' ? { pageId: budgetPage, expected: `${p.limit.toLocaleString()}천원 이하`, actual: `${r.total.toLocaleString()}천원` } : {});
    }
  }
  const nums = new Map<string, string>();
  for (const p of orderedPages(b)) {
    const lines = pageLines(p);
    lines.forEach((ln, i) => {
      const line = i + 1;
      let m: RegExpExecArray | null;
      if ((m = /상근\s*(?:인력\s*)?(\d+)\s*명/.exec(ln)) && +m[1] < s.minStaff) push('인력', `상근 ${m[1]}명이 최소 ${s.minStaff}명 미만입니다`, '높음', { pageId: p.id, line, expected: `${s.minStaff}명 이상`, actual: `${m[1]}명` });
      const qty: [RegExp, number, string][] = [[/특강[^,.\n]*?(\d+)\s*회/, 10, '취업·직무 특강'], [/멘토링[^,.\n]*?(\d+)\s*회/, 8, '취업멘토링'], [/매칭(?:행사|데이)[^,.\n]*?(\d+)\s*회/, 5, '매칭행사']];
      for (const [re, min, label] of qty) { const q = re.exec(ln); if (q && +q[1] < min) push('과업 수량', `${label} "연 ${q[1]}회"가 RFP(${min}회 이상)보다 적습니다`, '높음', { pageId: p.id, line, expected: `${min}회 이상`, actual: `${q[1]}회` }); }
      if ((m = /착수보고[^.\n]*?(\d+)\s*일/.exec(ln)) && +m[1] !== 7) push('기한', `착수보고 기한 "${m[1]}일 이내"가 RFP(계약일로부터 1주일 이내)와 다릅니다`, '낮음', { pageId: p.id, line, expected: '1주일 이내', actual: `${m[1]}일 이내` });
      if (/2023\s*[·,~]\s*2024/.test(ln)) push('연도', '수요조사 비교연도 "2023·2024"가 RFP(2024·2025)와 다릅니다', '낮음', { pageId: p.id, line, expected: '2024·2025', actual: '2023·2024' });
      if (/7\s*년간/.test(ln)) push('연도', '"7년간"이 3개년 표와 맞지 않습니다', '낮음', { pageId: p.id, line, expected: '최근 3개년', actual: '7년간' });
      const nm = /2024\s*년\s*취업자\s*(?:수\s*)?(\d+)\s*명/.exec(ln);
      if (nm) {
        const prev = nums.get('2024취업자');
        if (prev && prev !== nm[1]) push('수치 일치', `2024년 취업자 수가 ${prev}명과 ${nm[1]}명으로 다릅니다`, '중간', { pageId: p.id, line, expected: '한 값으로 통일', actual: `${prev}명 ↔ ${nm[1]}명` });
        else nums.set('2024취업자', nm[1]);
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
  return out.map((v, i) => ({ ...v, id: `V-${String(i + 1).padStart(2, '0')}` }));
}

export function unconfirmedDefinite(b: BidDB) {
  const cards = cardsOf();
  return b.pages.flatMap((p) => findDefiniteClaims(p, cards).map((h) => ({ pageId: p.id, ...h })));
}

export function computeFit(b: BidDB): Fit | null {
  if (!b.fit) return null;
  const f = clone(b.fit);
  const cards = cardsOf().filter((c) => fx.QUAL_CARD_IDS.includes(c.id) && usableCard(b, c));
  const q = f.items.find((i) => i.key === 'qualification');
  if (q) {
    if (cards.some((c) => c.status === 'confirmed')) { q.result = '충족'; q.explanation = '확인됨 카드로 실적 요건(최근 3년 단일 1억원 이상, 직업소개·직업지도 명시)을 뒷받침한다.'; }
    else if (cards.some((c) => c.status === 'unconfirmed')) { q.result = '확인 필요'; q.explanation = '실적 요건의 근거 카드가 모두 미확인이다. 카드를 확인하기 전에는 「충족」으로 쓰지 않는다.'; }
    else { q.result = '미충족'; q.explanation = '사용할 수 있는 근거 카드가 없다.'; }
  }
  const comp = f.items.find((i) => i.key === 'competition');
  if (comp) {
    if (b.memo.text.trim()) { comp.result = '담당자 메모 반영'; comp.explanation = `담당자 메모: ${b.memo.text.trim()}`; }
    else { comp.result = '담당자 입력 필요'; comp.explanation = '담당자 메모가 없다. 현 수행기관과 예상 경쟁사는 담당자 메모만 근거로 쓴다.'; }
  }
  return f;
}

export function latestRound(b: BidDB): ReviewRound | null { return b.rounds[b.rounds.length - 1] ?? null; }

export function exitCriteriaFor(b: BidDB): ExitCriteriaResponse {
  const round = latestRound(b);
  const cw = buildCrosswalk(b.analysis?.evalItems ?? [], requirementsWithPages(b), b.pages);
  const nonQuant = b.analysis?.evalItems.filter((e) => !e.quantitative && !e.price).map((e) => e.id) ?? [];
  const grades = nonQuant.map((id) => round?.mockEval.find((m) => m.evalItemId === id)?.grade ?? '미평가');
  const highOpen = b.comments.filter((c) => c.severity === '높음' && c.status === '미처리').length;
  const rehearsalOpen = b.comments.filter((c) => c.source === '리허설' && c.status === '미처리').length;
  const criteria = exitCriteria({
    reqCoveragePct: cw.coveragePct, ruleViolations: round ? runRuleChecks(b).length : 999, nonQuantGrades: round ? grades : [],
    highOpen, unconfirmedDefinite: unconfirmedDefinite(b).length, rehearsalOpen,
  });
  if (!round) for (const c of criteria) if (c.id === 'coverage' || c.id === 'grades') { c.passed = false; c.remaining = '검사 실행 전'; }
  return { criteria, allPassed: criteria.every((c) => c.passed), round: round?.round ?? null, unresolvedHigh: highOpen };
}

export const scoreRange = (b: BidDB, evalItemId: string, grade: string) => {
  const g = b.analysis?.evalItems.find((e) => e.id === evalItemId)?.grades.find((x) => x.name === grade);
  return g ? `${g.max}~${g.min}` : '-';
};
const GRADES = ['매우우수', '우수', '보통', '미흡', '매우미흡'];
export const bumpGrade = (g: string) => GRADES[Math.max(0, gradeRank(g) - 1)];

export function makeRound(b: BidDB): ReviewRound {
  const prev = latestRound(b);
  const n = (prev?.round ?? 0) + 1;
  const base: MockEvalRow[] = clone(prev?.mockEval ?? fx.mockEval1);
  const edited = new Set<string>();
  for (const p of b.pages) {
    const hist = b.history[p.id] ?? [];
    if (hist.some((h) => h.version > 1 && (!prev || h.savedAt > prev.createdAt)) && p.evalItemId) edited.add(p.evalItemId);
  }
  const mockEval = base.map((r) => {
    const grade = edited.has(r.evalItemId) ? bumpGrade(r.grade) : r.grade;
    return { ...r, grade, scoreRange: scoreRange(b, r.evalItemId, grade), reason: edited.has(r.evalItemId) && grade !== r.grade ? `${r.reason} → 수정이 반영되어 등급이 올랐다` : r.reason };
  });
  return {
    round: n, createdAt: new Date().toISOString(), violations: runRuleChecks(b), mockEval,
    competitorStrongest: clone(prev?.competitorStrongest ?? fx.round1.competitorStrongest),
    competitorWeakest: clone(prev?.competitorWeakest ?? fx.round1.competitorWeakest),
    evidenceChecks: unconfirmedDefinite(b).map((h) => `${h.pageId}: "${h.sentence.slice(0, 40)}…" — 근거 카드 ${h.cardIds.join(', ')} 미확인`),
    expertChecked: false, expertNote: '', source: 'sample',
  };
}

// ---------- 단계 상태·개요 ----------
export function computeStages(b: BidDB): Record<'1' | '2' | '3' | '4', StageStatus> {
  const cur = b.decisions.current;
  const rc = b.decisions.recheck;
  const s2done = !!b.analysis && cur.G3?.result === '승인' && cur.G4?.result === '승인' && !rc.includes('G3') && !rc.includes('G4');
  const bodyPages = orderedPages(b);
  const g5ok = b.decisions.g5.submit?.result === '승인' && b.decisions.g5.present?.result === '승인';
  const stage = {
    '1': b.analysis ? 'done' : 'active',
    '2': !b.analysis ? 'waiting' : rc.includes('G3') || rc.includes('G4') ? 'recheck' : s2done ? 'done' : 'active',
    '3': !b.outline ? 'waiting' : bodyPages.length > 0 && bodyPages.every((p) => pageStatus(p).complete) ? 'done' : 'active',
    '4': bodyPages.length === 0 ? 'waiting' : rc.includes('G5') ? 'recheck' : g5ok ? 'done' : 'active',
  } as Record<'1' | '2' | '3' | '4', StageStatus>;
  return stage;
}

export function overviewOf(b: BidDB): BidOverview {
  const stages = computeStages(b);
  const first = (['1', '2', '3', '4'] as const).find((k) => stages[k] !== 'done');
  b.bid.stageStatus = stages;
  b.bid.stage = (first ? Number(first) : 4) as 1 | 2 | 3 | 4;

  const s = b.bid.settings;
  const cur = b.decisions.current;
  const risks: AttentionItem[] = [];
  if (b.outline) { const c = countPages(b.outline, s.bodyPageLimit, s.excludePenalty); if (c.over > 0) risks.push({ level: 'risk', text: `분량 초과: 본문 ${c.body}쪽 / 상한 ${c.limit}쪽 (감점 ${c.overPenalty}점)`, route: 'outline' }); }
  const uncovered = findUncoveredRequirements(requirementsWithPages(b), b.pages);
  if (b.pages.length && uncovered.length) risks.push({ level: 'risk', text: `대응 페이지 없는 필수 요구 ${uncovered.length}건 (${uncovered.slice(0, 3).join(', ')}${uncovered.length > 3 ? ' 외' : ''})`, route: 'crosswalk' });
  const unmasked = b.pages.reduce((n, p) => n + findUnmaskedNames(p.content, s.maskNames).length, 0);
  if (unmasked) risks.push({ level: 'risk', text: `마스킹되지 않은 인력 성명 ${unmasked}건`, route: 'editor' });
  if (b.programs) { const t = b.programs.programs.reduce((n, p) => n + p.budget.reduce((m, l) => m + l.amount, 0), 0); if (t > b.programs.limit) risks.push({ level: 'risk', text: `신규사업 예산 ${t.toLocaleString()}천원이 한도 ${b.programs.limit.toLocaleString()}천원 초과`, route: 'programs' }); }

  const supplements: AttentionItem[] = [];
  const ev = b.analysis?.evalItems ?? [];
  for (const c of b.matrix ?? []) {
    if (c.verdict === '위험') risks.push({ level: 'risk', text: `매트릭스 위험: ${ev.find((e) => e.id === c.evalItemId)?.name} — ${c.note}`, route: 'matrix' });
    if (c.verdict === '보완') supplements.push({ level: 'supplement', text: `보완: ${ev.find((e) => e.id === c.evalItemId)?.name} — ${c.note}${c.supplement ? ` (${c.supplement})` : ''}`, route: 'matrix' });
  }
  for (const n of b.needs) supplements.push({ level: 'supplement', text: `추가 자료 요청: ${n}`, route: 'matrix' });

  const others: AttentionItem[] = [];
  const qualIds = b.fit ? fx.QUAL_CARD_IDS.filter((id) => { const c = cardsOf().find((x) => x.id === id); return c && usableCard(b, c) && c.status === 'unconfirmed'; }) : [];
  const qualUnconfirmed = qualIds.length;
  if (qualUnconfirmed) others.push({ level: 'other', text: `미확인 카드 ${qualUnconfirmed}건(${qualIds.join(', ')})이 자격 판단에 쓰였습니다`, route: `/profile?focus=${qualIds.join(',')}` });
  const df = unconfirmedDefinite(b).length;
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

  return {
    bid: b.bid, next, attention: [...risks, ...supplements, ...others], decisions: b.decisions,
    recentJobs: [...b.jobs].reverse().slice(0, 6),
    counts: { highOpen, incompleteHighPages: incompleteHigh, unconfirmedQualCards: qualUnconfirmed },
  };
}
