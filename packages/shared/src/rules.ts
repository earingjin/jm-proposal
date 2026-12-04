// 규칙 함수 (PRD 4.5). 정답이 정해진 계산은 순수 함수로 한 번만 만든다.
import type {
  BudgetLine, CapabilityCard, EvalItem, Outline, OutlineEntry, Page, Requirement, WinTheme,
} from './types';

// ---------- 등급 간 점수 차 · 득점 레버 ----------
/** 등급 하나 차이의 최대 점수 차: 인접 등급 상한의 차이 중 최댓값 (신규사업 25점: 25-20=5). */
export function gradeGap(item: EvalItem): number {
  const g = [...item.grades].sort((a, b) => b.max - a.max);
  let gap = 0;
  for (let i = 0; i < g.length - 1; i++) gap = Math.max(gap, g[i].max - g[i + 1].max);
  return gap;
}

export interface LeverRow { item: EvalItem; gap: number; rank: number | null; fixedOnly: boolean; reason: string }
/** 득점 레버 순위. 계량·가격은 순위에서 빼고 "작성으로 바꿀 수 없음, 확인만"으로 따로 둔다. */
export function leverRanking(items: EvalItem[]): LeverRow[] {
  const writable = items.filter((i) => !i.quantitative && !i.price);
  const fixed = items.filter((i) => i.quantitative || i.price);
  const rows = writable.map((item) => ({ item, gap: gradeGap(item) }));
  rows.sort((a, b) => b.gap - a.gap || b.item.points - a.item.points || Number(!!b.item.isNewThisYear) - Number(!!a.item.isNewThisYear));
  return [
    ...rows.map((r, i) => ({
      item: r.item, gap: r.gap, rank: i + 1, fixedOnly: false,
      reason: `등급 하나 차이 최대 ${r.gap}점${r.item.isNewThisYear ? ' · 전년 대비 신규 요구' : ''}`,
    })),
    ...fixed.map((item) => ({ item, gap: gradeGap(item), rank: null, fixedOnly: true, reason: '작성으로 바꿀 수 없음, 확인만' })),
  ];
}

// ---------- 예산·인력 검산 ----------
export interface BudgetInput {
  items: BudgetLine[];
  limit: number; // 천원
  fixedRatio?: number; // % 정액 부문 비율
  fixedRatioCap: number;
  staffCount?: number;
  minStaff: number;
  nonResidentHours?: number;
  minHours: number;
}
export interface BudgetViolation { code: 'OVER_LIMIT' | 'FIXED_RATIO' | 'STAFF' | 'HOURS'; message: string }
export interface BudgetResult {
  total: number; remaining: number; over: number; violations: BudgetViolation[]; adjusted: BudgetLine[] | null;
}
export function checkBudget(i: BudgetInput): BudgetResult {
  const total = i.items.reduce((s, l) => s + (Number.isFinite(l.amount) ? l.amount : 0), 0);
  const over = Math.max(0, total - i.limit);
  const violations: BudgetViolation[] = [];
  if (over > 0) violations.push({ code: 'OVER_LIMIT', message: `합계 ${fmt(total)}천원이 한도 ${fmt(i.limit)}천원을 ${fmt(over)}천원 넘습니다` });
  if (i.fixedRatio !== undefined && i.fixedRatio > i.fixedRatioCap)
    violations.push({ code: 'FIXED_RATIO', message: `정액 부문 ${i.fixedRatio}%가 상한 ${i.fixedRatioCap}%를 넘습니다` });
  if (i.staffCount !== undefined && i.staffCount < i.minStaff)
    violations.push({ code: 'STAFF', message: `상근 ${i.staffCount}명이 최소 ${i.minStaff}명 미만입니다` });
  if (i.nonResidentHours !== undefined && i.nonResidentHours < i.minHours)
    violations.push({ code: 'HOURS', message: `비상주 ${fmt(i.nonResidentHours)}시간이 최소 ${fmt(i.minHours)}시간 미만입니다` });
  return { total, remaining: i.limit - total, over, violations, adjusted: over > 0 ? scaleBudget(i.items, i.limit) : null };
}
/** 항목 비례 축소안: 각 항목을 같은 비율로 줄이고 천원 단위 내림 → 합계는 항상 한도 이내. */
export function scaleBudget(items: BudgetLine[], limit: number): BudgetLine[] {
  const total = items.reduce((s, l) => s + l.amount, 0);
  if (total <= limit || total === 0) return items.map((l) => ({ ...l }));
  const r = limit / total;
  return items.map((l) => ({ ...l, amount: Math.floor(l.amount * r) }));
}
const fmt = (n: number) => n.toLocaleString('ko-KR');

// ---------- 분량 계산·배분 ----------
const EXCLUDED_KINDS: OutlineEntry['kind'][] = ['cover', 'toc', 'divider', 'final'];
export interface PageCount {
  body: number; limit: number; over: number; overPenalty: number;
  unscoredPages: number; unscoredRatio: number; unscoredWarn: boolean;
}
export function countPages(outline: Outline | OutlineEntry[], limit: number, penaltyPerOver = -0.5): PageCount {
  const entries = Array.isArray(outline) ? outline : outline.entries;
  const bodyEntries = entries.filter((e) => !EXCLUDED_KINDS.includes(e.kind));
  const body = bodyEntries.reduce((s, e) => s + e.pages, 0);
  const over = Math.max(0, body - limit);
  // 배점 없는 장(회사소개 등): 평가항목이 없고 조견표도 아닌 본문
  const unscored = bodyEntries.filter((e) => e.kind === 'body' && !e.evalItemId);
  const unscoredPages = unscored.reduce((s, e) => s + e.pages, 0);
  const unscoredRatio = body === 0 ? 0 : unscoredPages / body;
  return { body, limit, over, overPenalty: over > 0 ? penaltyPerOver : 0, unscoredPages, unscoredRatio, unscoredWarn: unscoredRatio > 0.1 };
}

export interface AllocSection { id: string; points: number; tasks?: number; isLever?: boolean; fixed?: number }
/** 배점 비례 + 득점 레버 가중 + 필수 과업 수로 쪽수를 나눠 합계를 정확히 limit에 맞춘다. 모든 장은 최소 1쪽. */
export function allocatePages(sections: AllocSection[], limit: number): Record<string, number> {
  const out: Record<string, number> = {};
  let remaining = limit;
  const flex: AllocSection[] = [];
  for (const s of sections) {
    if (s.fixed !== undefined) { out[s.id] = s.fixed; remaining -= s.fixed; } else flex.push(s);
  }
  const unscored = flex.filter((s) => s.points <= 0);
  const scored = flex.filter((s) => s.points > 0);
  for (const s of unscored) { out[s.id] = 1; remaining -= 1; }
  const weights = scored.map((s) => s.points * (s.isLever ? 1.3 : 1) + (s.tasks ?? 0) * 0.5);
  const wsum = weights.reduce((a, b) => a + b, 0) || 1;
  const budget = Math.max(remaining, scored.length);
  const raw = weights.map((w) => (w / wsum) * budget);
  const base = raw.map((r) => Math.max(1, Math.floor(r)));
  let used = base.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac);
  for (let k = 0; used < budget && order.length; k++, used++) base[order[k % order.length].i]++;
  // 초과 시 가장 큰 장에서 덜어 낸다
  while (used > budget) {
    let mi = -1;
    base.forEach((v, i) => { if (v > 1 && (mi < 0 || v > base[mi])) mi = i; });
    if (mi < 0) break;
    base[mi]--; used--;
  }
  scored.forEach((s, i) => { out[s.id] = base[i]; });
  return out;
}

// ---------- 텍스트 검사 ----------
export interface TextHit { rule: string; line: number; start: number; end: number; text: string; suggestion: string }

const FORBIDDEN: { rule: string; re: RegExp; suggestion: string }[] = [
  { rule: '금지 표현', re: /[가-힣]*\s?할 수도 있[가-힣]*/g, suggestion: '"~하겠습니다"처럼 단정하는 계획 문장으로 바꾸세요' },
  { rule: '금지 표현', re: /[가-힣]*이 가능하[가-힣]*/g, suggestion: '"~을 수행합니다/제공합니다"처럼 구체적인 행위로 바꾸세요' },
  { rule: '금지 표현', re: /[가-힣]*을 고려하고 있[가-힣]*/g, suggestion: '"~을 반영하겠습니다"처럼 약속 문장으로 바꾸세요' },
  { rule: '금지 표현', re: /[가-힣]*에 동의한다/g, suggestion: '"~을 준수하겠습니다"로 바꾸세요' },
];
export function findForbiddenPhrases(text: string): TextHit[] {
  return scanLines(text, FORBIDDEN);
}
const INTERNAL: { rule: string; re: RegExp; suggestion: string }[] = [
  { rule: '내부 문구', re: /확인 필요/g, suggestion: '「메모로 옮기기」: 본문에서 빼고 내부 메모로 옮기세요' },
  { rule: '내부 문구', re: /입력 필요/g, suggestion: '「메모로 옮기기」: 본문에서 빼고 내부 메모로 옮기세요' },
  { rule: '내부 문구', re: /TODO|추후 작성/g, suggestion: '「메모로 옮기기」: 본문에서 빼고 내부 메모로 옮기세요' },
];
export function findInternalPhrases(text: string): TextHit[] {
  return scanLines(text, INTERNAL);
}
function scanLines(text: string, rules: { rule: string; re: RegExp; suggestion: string }[]): TextHit[] {
  const hits: TextHit[] = [];
  text.split('\n').forEach((ln, idx) => {
    for (const r of rules) {
      const re = new RegExp(r.re.source, 'g');
      let m: RegExpExecArray | null;
      while ((m = re.exec(ln))) {
        hits.push({ rule: r.rule, line: idx + 1, start: m.index, end: m.index + m[0].length, text: m[0].trim() || m[0], suggestion: r.suggestion });
        if (m[0].length === 0) re.lastIndex++;
      }
    }
  });
  return hits;
}

export function maskName(name: string): string {
  return name.length <= 1 ? name : name[0] + '*'.repeat(name.length - 1);
}
export interface MaskHit { name: string; line: number; start: number; suggestion: string }
export function findUnmaskedNames(text: string, names: string[]): MaskHit[] {
  const hits: MaskHit[] = [];
  text.split('\n').forEach((ln, idx) => {
    for (const n of names) {
      let from = 0;
      for (;;) {
        const at = ln.indexOf(n, from);
        if (at < 0) break;
        hits.push({ name: n, line: idx + 1, start: at, suggestion: `「${maskName(n)}」로 바꾸세요` });
        from = at + n.length;
      }
    }
  });
  return hits;
}

const DEFINITE_RE = /(했습니다|하였습니다|해 왔습니다|보유하고 있습니다|보유합니다|명을 보유|확보하였습니다|확보했습니다|운영하고 있습니다|체결했습니다|체결하였습니다|\d+\s?개 ?(?:사|기업)와 협약)/;
export interface DefiniteHit { sentence: string; line: number; cardIds: string[]; suggestion: string }
/** 미확인(또는 사용 금지) 카드에 기댄 확정 문장. 문장 안에 [CARD-…] 표지가 있으면 그 카드만, 없으면 페이지 연결 카드를 본다. */
export function findDefiniteClaims(page: Pick<Page, 'content' | 'cardIds'>, cards: Pick<CapabilityCard, 'id' | 'status'>[]): DefiniteHit[] {
  const byId = new Map(cards.map((c) => [c.id, c]));
  const hits: DefiniteHit[] = [];
  page.content.split('\n').forEach((ln, idx) => {
    const sentences = ln.split(/(?<=[.다요])\s+/).filter(Boolean);
    for (const s of sentences) {
      if (!DEFINITE_RE.test(s)) continue;
      const tagged = [...s.matchAll(/\[(CARD-[A-Z]+-\d+)\]/g)].map((m) => m[1]);
      const ids = tagged.length ? tagged : page.cardIds;
      const bad = ids.filter((id) => { const c = byId.get(id); return c && c.status !== 'confirmed'; });
      const anyConfirmed = ids.some((id) => byId.get(id)?.status === 'confirmed');
      if (bad.length && (tagged.length || !anyConfirmed)) {
        hits.push({
          sentence: s.trim(), line: idx + 1, cardIds: bad,
          suggestion: '확인되지 않은 근거입니다. "~을 확보하겠습니다"처럼 계획 문체로 바꾸세요',
        });
      }
    }
  });
  return hits;
}

// ---------- 요구 대응 · 조견표 · 테마 추적 ----------
export function findUncoveredRequirements(reqs: Requirement[], pages: Pick<Page, 'id' | 'reqIds'>[]): string[] {
  const covered = new Set(pages.flatMap((p) => p.reqIds));
  return reqs.filter((r) => r.level === '필수' && !covered.has(r.id)).map((r) => r.id);
}

export interface CrosswalkRow { evalItemId: string; name: string; points: number; pageIds: string[] }
export interface ReqCoverRow { reqId: string; text: string; level: string; pageIds: string[]; missing: boolean }
export interface Crosswalk { evalRows: CrosswalkRow[]; reqRows: ReqCoverRow[]; missingReqIds: string[]; coveragePct: number }
export function buildCrosswalk(evalItems: EvalItem[], reqs: Requirement[], pages: Pick<Page, 'id' | 'reqIds' | 'evalItemId'>[]): Crosswalk {
  const evalRows = evalItems.map((e) => ({ evalItemId: e.id, name: e.name, points: e.points, pageIds: pages.filter((p) => p.evalItemId === e.id).map((p) => p.id) }));
  const reqRows = reqs.map((r) => {
    const pageIds = pages.filter((p) => p.reqIds.includes(r.id)).map((p) => p.id);
    return { reqId: r.id, text: r.text, level: r.level, pageIds, missing: r.level === '필수' && pageIds.length === 0 };
  });
  reqRows.sort((a, b) => Number(b.missing) - Number(a.missing));
  const must = reqs.filter((r) => r.level === '필수');
  const missingReqIds = reqRows.filter((r) => r.missing).map((r) => r.reqId);
  const coveragePct = must.length === 0 ? 100 : Math.round(((must.length - missingReqIds.length) / must.length) * 1000) / 10;
  return { evalRows, reqRows, missingReqIds, coveragePct };
}

export interface ThemeTrackPage { pageId: string; title: string; evalItemId?: string; high: boolean; role: string; themeIds: string[]; warn: boolean }
export interface ThemeZone { themeId: string; vision: boolean; high: boolean; closing: boolean; missingZones: string[] }
export interface ThemeTracking { pages: ThemeTrackPage[]; zones: ThemeZone[]; warnings: string[]; themeIds: string[] }
/** 고배점 = 비계량 평가항목 중 배점 상위 2개 */
export function trackThemes(
  pages: Pick<Page, 'id' | 'title' | 'evalItemId' | 'themeIds'>[],
  outline: OutlineEntry[],
  themes: Pick<WinTheme, 'id' | 'selected'>[],
  evalItems: EvalItem[],
): ThemeTracking {
  const selected = themes.filter((t) => t.selected).map((t) => t.id);
  const highIds = new Set(
    evalItems.filter((e) => !e.quantitative && !e.price).sort((a, b) => b.points - a.points).slice(0, 2).map((e) => e.id),
  );
  const roleOf = new Map(outline.map((o) => [o.id, o.role ?? 'normal']));
  const rows: ThemeTrackPage[] = pages.map((p) => {
    const high = !!p.evalItemId && highIds.has(p.evalItemId);
    const sel = p.themeIds.filter((t) => selected.includes(t));
    return { pageId: p.id, title: p.title, evalItemId: p.evalItemId, high, role: roleOf.get(p.id) ?? 'normal', themeIds: p.themeIds, warn: high && sel.length === 0 };
  });
  const zones: ThemeZone[] = selected.map((id) => {
    const has = (f: (r: ThemeTrackPage) => boolean) => rows.some((r) => f(r) && r.themeIds.includes(id));
    const z = { themeId: id, vision: has((r) => r.role === 'vision'), high: has((r) => r.high), closing: has((r) => r.role === 'closing') };
    return { ...z, missingZones: [!z.vision && '비전', !z.high && '고배점 장', !z.closing && '맺음말'].filter(Boolean) as string[] };
  });
  const warnings = rows.filter((r) => r.warn).map((r) => `${r.pageId} ${r.title}: 고배점 항목인데 선택 테마가 없습니다`);
  return { pages: rows, zones, warnings, themeIds: selected };
}

// ---------- 모의 평가 ----------
const GRADE_ORDER = ['매우우수', '우수', '보통', '미흡', '매우미흡'];
export const gradeRank = (g: string) => { const i = GRADE_ORDER.indexOf(g); return i < 0 ? GRADE_ORDER.length : i; };
export type Trend = 'up' | 'same' | 'down';
export function compareGrade(prev: string, next: string): Trend {
  const d = gradeRank(prev) - gradeRank(next);
  return d > 0 ? 'up' : d < 0 ? 'down' : 'same';
}
/** 같은 초안 두 번 채점: 항목별 등급 차이가 두 구간 이상이면 불안정 (S07) */
export function isUnstable(a: { evalItemId: string; grade: string }[], b: { evalItemId: string; grade: string }[]): string[] {
  const bm = new Map(b.map((x) => [x.evalItemId, x.grade]));
  return a.filter((x) => bm.has(x.evalItemId) && Math.abs(gradeRank(x.grade) - gradeRank(bm.get(x.evalItemId)!)) >= 2).map((x) => x.evalItemId);
}

// ---------- 반복 종료 판정 ----------
export interface ExitInput {
  reqCoveragePct: number; ruleViolations: number; nonQuantGrades: string[];
  highOpen: number; unconfirmedDefinite: number; rehearsalOpen: number;
}
export interface ExitCriterion { id: 'coverage' | 'grades' | 'high' | 'definite' | 'rehearsal'; label: string; passed: boolean; remaining: string; route: string }
export function exitCriteria(i: ExitInput): ExitCriterion[] {
  const low = i.nonQuantGrades.filter((g) => gradeRank(g) > 1).length;
  return [
    { id: 'coverage', label: '요구 대응률 100% · 규칙 위반 0건', passed: i.reqCoveragePct >= 100 && i.ruleViolations === 0, remaining: `대응률 ${i.reqCoveragePct}% · 위반 ${i.ruleViolations}건`, route: 'crosswalk' },
    { id: 'grades', label: '모든 비계량 항목 「우수」 이상', passed: low === 0 && i.nonQuantGrades.length > 0, remaining: `우수 미만 ${low}건`, route: 'review' },
    { id: 'high', label: '높음 미해결 의견 0건', passed: i.highOpen === 0, remaining: `${i.highOpen}건`, route: 'comments' },
    { id: 'definite', label: '미확인 근거의 확정 표현 0건', passed: i.unconfirmedDefinite === 0, remaining: `${i.unconfirmedDefinite}건`, route: 'editor' },
    { id: 'rehearsal', label: '리허설 수정과제 처리', passed: i.rehearsalOpen === 0, remaining: `${i.rehearsalOpen}건`, route: 'rehearsal' },
  ];
}

// ---------- 다음 할 일 (FE-17) ----------
export interface NextInput {
  disqualifyRisks: number; undecided: string[]; unconfirmedQualCards: number; highOpen: number; incompleteHighPages: number;
  /** 자격 판단에 쓰인 미확인 카드 id. 있으면 안내 문구에 id를 넣고 프로파일 화면에서 그 카드를 강조한다 */
  unconfirmedQualCardIds?: string[];
}
export interface NextAction { kind: 'risk' | 'decision' | 'card' | 'comment' | 'page' | 'other'; label: string; route: string }
/** 우선순위: 실격 위험 → 미결정 G → 미확인 자격 카드 → 높음 미해결 → 미완성 고배점 페이지 → 기타 */
export function nextAction(i: NextInput): NextAction {
  if (i.disqualifyRisks > 0) return { kind: 'risk', label: `감점·실격 위험 ${i.disqualifyRisks}건을 먼저 해결하세요`, route: 'outline' };
  if (i.undecided.length > 0) return { kind: 'decision', label: `${i.undecided[0]} 결정이 필요합니다`, route: decisionRoute(i.undecided[0]) };
  if (i.unconfirmedQualCards > 0) return { kind: 'card', label: `미확인 카드 ${i.unconfirmedQualCards}건${i.unconfirmedQualCardIds?.length ? `(${i.unconfirmedQualCardIds.join(', ')})` : ''}이 자격 판단에 쓰였습니다 → 카드 확인하기`, route: i.unconfirmedQualCardIds?.length ? `/profile?focus=${i.unconfirmedQualCardIds.join(',')}` : '/profile' };
  if (i.highOpen > 0) return { kind: 'comment', label: `미처리 높음 의견 ${i.highOpen}건을 처리하세요`, route: 'comments' };
  if (i.incompleteHighPages > 0) return { kind: 'page', label: `미완성 고배점 페이지 ${i.incompleteHighPages}건을 완성하세요`, route: 'editor' };
  return { kind: 'other', label: '제출 준비 화면에서 종료 기준을 확인하세요', route: 'submit' };
}
export function decisionRoute(g: string): string {
  return ({ G1: 'fit', G2: 'fit', G3: 'themes', G4: 'programs', G5: 'submit' } as Record<string, string>)[g] ?? 'overview';
}

// ---------- 날짜 ----------
export function daysUntil(dateIso: string, now: Date = new Date()): number {
  const d = new Date(dateIso + (dateIso.length <= 10 ? 'T23:59:59' : ''));
  return Math.ceil((d.getTime() - now.getTime()) / 86400000);
}
export const isImminent = (deadline: string, now: Date = new Date(), days = 7) => { const d = daysUntil(deadline, now); return d >= 0 && d <= days; };
/** 기준일(YYYY-MM)이 12개월 이상 지났는지 */
export function isStale(asOf: string, now: Date = new Date(), months = 12): boolean {
  const [y, m] = asOf.split('-').map(Number);
  return (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - m) >= months;
}

// ---------- 페이지 상태 · 고배점 ----------
/** 고배점 = 비계량 평가항목 중 배점 상위 2개 */
export function highScoreIds(evalItems: EvalItem[]): string[] {
  return evalItems.filter((e) => !e.quantitative && !e.price).sort((a, b) => b.points - a.points).slice(0, 2).map((e) => e.id);
}
/** 6요소 중 헤드 메시지·요구 대응·승부 테마가 비면 미완성. 평가항목이 없는 장(회사소개 등)은 요구 대응을 면제한다. */
export function pageStatus(p: Pick<Page, 'head' | 'reqIds' | 'themeIds' | 'evalItemId'>): { complete: boolean; missing: string[] } {
  const missing: string[] = [];
  if (!p.head.trim()) missing.push('헤드 메시지');
  if (p.evalItemId && p.reqIds.length === 0) missing.push('요구 대응');
  if (p.themeIds.length === 0) missing.push('승부 테마');
  return { complete: missing.length === 0, missing };
}
/** 테마 칸 5개가 모두 찼는지 */
export function themeComplete(t: Pick<WinTheme, 'hotButtonId' | 'cardIds' | 'how' | 'benefit' | 'kpiIds' | 'evidence'>): { complete: boolean; missing: string[] } {
  const missing: string[] = [];
  if (!t.hotButtonId) missing.push('발주처 문제');
  if (t.cardIds.length === 0) missing.push('JM 근거');
  if (!t.how.trim()) missing.push('실행 방법');
  if (!t.benefit.trim() && t.kpiIds.length === 0) missing.push('발주처 이익');
  if (!t.evidence.trim()) missing.push('증빙');
  return { complete: missing.length === 0, missing };
}
/** 신규사업 11칸 중 필수 구조(예산·KPI) 누락 확인 (R06) */
export function programStructure(p: { hotButtonId: string; name: string; definition: string; target: string; content: string; cardIds: string[]; clientResources: string; budget: BudgetLine[]; schedule: string; kpiIds: string[]; indicatorContribution: string; risks: string }): string[] {
  const miss: string[] = [];
  if (!p.hotButtonId) miss.push('발주처 문제');
  if (!p.name.trim() || !p.definition.trim()) miss.push('사업명·한 줄 정의');
  if (!p.target.trim()) miss.push('대상·규모');
  if (!p.content.trim()) miss.push('프로그램 내용');
  if (p.cardIds.length === 0) miss.push('JM 근거');
  if (!p.clientResources.trim()) miss.push('발주처 자원 활용');
  if (p.budget.length === 0 || p.budget.every((b) => !b.amount)) miss.push('예산');
  if (!p.schedule.trim()) miss.push('일정');
  if (p.kpiIds.length === 0) miss.push('KPI');
  if (!p.indicatorContribution.trim()) miss.push('신규 지표 기여');
  if (!p.risks.trim()) miss.push('위험과 대응');
  return miss;
}
export const themeAllPass = (t: Pick<WinTheme, 'checks'>) => t.checks.length === 4 && t.checks.every((c) => c.result === 'pass');
