import { describe, it, expect } from 'vitest';
import {
  gradeGap, leverRanking, checkBudget, scaleBudget, countPages, allocatePages,
  findForbiddenPhrases, findInternalPhrases, findUnmaskedNames, maskName, findDefiniteClaims,
  findUncoveredRequirements, buildCrosswalk, trackThemes, compareGrade, isUnstable, exitCriteria,
  nextAction, isImminent, isStale,
} from './rules';
import type { EvalItem, OutlineEntry, Requirement } from './types';

const grades = (top: [number, number], rest: [number, number][]) => [
  { name: '매우우수', min: top[0], max: top[1] },
  ...rest.map((r, i) => ({ name: ['우수', '보통', '미흡', '매우미흡'][i], min: r[0], max: r[1] })),
];
const ev = (id: string, name: string, points: number, g: EvalItem['grades'], extra: Partial<EvalItem> = {}): EvalItem => ({
  id, name, points, quantitative: false, detail: '', grades: g, rfpRef: null, source: 'sample', ...extra,
});
const items: EvalItem[] = [
  ev('EV-1', '신규사업제안', 25, grades([21, 25], [[16, 20], [11, 15], [6, 10], [0, 5]]), { isNewThisYear: true }),
  ev('EV-2', '사업관리역량', 20, grades([17, 20], [[13, 16], [9, 12], [5, 8], [0, 4]])),
  ev('EV-3', '과업수행능력', 15, grades([13, 15], [[10, 12], [7, 9], [4, 6], [0, 3]])),
  ev('EV-4', '성과관리역량', 10, grades([9, 10], [[7, 8], [5, 6], [3, 4], [0, 2]])),
  ev('EV-5', '과업수행계획', 10, grades([9, 10], [[7, 8], [5, 6], [3, 4], [0, 2]])),
  ev('EV-6', '계량', 10, [], { quantitative: true }),
  ev('EV-7', '입찰가격', 10, [], { price: true }),
];

describe('득점 레버 (S02)', () => {
  it('신규사업 25점은 등급 하나 차이가 5점', () => expect(gradeGap(items[0])).toBe(5));
  it('1·2위는 신규사업제안·사업관리역량, 계량·가격은 순위 없이 확인만', () => {
    const r = leverRanking(items);
    expect(r[0].item.id).toBe('EV-1');
    expect(r[1].item.id).toBe('EV-2');
    const fixed = r.filter((x) => x.fixedOnly).map((x) => x.item.id);
    expect(fixed).toEqual(['EV-6', 'EV-7']);
    expect(r.find((x) => x.item.id === 'EV-6')!.rank).toBeNull();
  });
});

describe('예산 검산 (S06, T05)', () => {
  const base = { limit: 15000, fixedRatioCap: 61, minStaff: 5, minHours: 1500 };
  it('한도 이내면 위반 없음, 잔액 계산', () => {
    const r = checkBudget({ ...base, items: [{ id: 'a', name: 'a', amount: 9000, fixed: false }, { id: 'b', name: 'b', amount: 4000, fixed: false }] });
    expect(r.total).toBe(13000); expect(r.remaining).toBe(2000); expect(r.violations).toEqual([]); expect(r.adjusted).toBeNull();
  });
  it('초과 시 초과액·조정안, 조정안 합계는 한도 이내', () => {
    const items = [{ id: 'a', name: 'a', amount: 12000, fixed: false }, { id: 'b', name: 'b', amount: 6001, fixed: false }, { id: 'c', name: 'c', amount: 3333, fixed: true }];
    const r = checkBudget({ ...base, items });
    expect(r.over).toBe(21334 - 15000);
    expect(r.violations[0].code).toBe('OVER_LIMIT');
    const sum = r.adjusted!.reduce((s, l) => s + l.amount, 0);
    expect(sum).toBeLessThanOrEqual(15000);
    expect(checkBudget({ ...base, items: r.adjusted! }).over).toBe(0);
  });
  it('경계값: 정액 61.1%, 상근 4명, 비상주 1,499시간은 위반, 61/5/1500은 통과', () => {
    const it0 = [{ id: 'a', name: 'a', amount: 1, fixed: false }];
    const bad = checkBudget({ ...base, items: it0, fixedRatio: 61.1, staffCount: 4, nonResidentHours: 1499 });
    expect(bad.violations.map((v) => v.code).sort()).toEqual(['FIXED_RATIO', 'HOURS', 'STAFF']);
    const ok = checkBudget({ ...base, items: it0, fixedRatio: 61, staffCount: 5, nonResidentHours: 1500 });
    expect(ok.violations).toEqual([]);
  });
  it('scaleBudget은 한도 이내면 그대로', () => {
    expect(scaleBudget([{ id: 'a', name: 'a', amount: 10, fixed: false }], 100)[0].amount).toBe(10);
  });
});

describe('분량 계산·배분', () => {
  const e = (id: string, kind: OutlineEntry['kind'], pages: number, evalItemId?: string): OutlineEntry => ({ id, chapter: id, title: id, kind, pages, evalItemId });
  it('표지·목차·간지·최종면은 본문 합계에서 빠진다', () => {
    const a = [e('c', 'cover', 1), e('p1', 'body', 10, 'EV-1'), e('d', 'divider', 1), e('f', 'final', 1)];
    expect(countPages(a, 40).body).toBe(10);
  });
  it('41쪽이면 초과 1쪽, 감점 -0.5', () => {
    const r = countPages([e('p1', 'body', 41, 'EV-1')], 40);
    expect(r.over).toBe(1); expect(r.overPenalty).toBe(-0.5);
  });
  it('배점 없는 장이 10%를 넘으면 안내', () => {
    const a = [e('p1', 'body', 35, 'EV-1'), e('co', 'body', 5)];
    const r = countPages(a, 40);
    expect(r.unscoredWarn).toBe(true);
    expect(countPages([e('p1', 'body', 38, 'EV-1'), e('co', 'body', 2)], 40).unscoredWarn).toBe(false);
  });
  it('기본 배분 합계는 상한과 같고 득점 레버가 더 받는다', () => {
    const r = allocatePages([
      { id: 'cw', points: 0, fixed: 1 },
      { id: 'a', points: 25, isLever: true }, { id: 'b', points: 20, isLever: true },
      { id: 'c', points: 15 }, { id: 'd', points: 10 }, { id: 'e', points: 10 }, { id: 'co', points: 0 },
    ], 40);
    expect(Object.values(r).reduce((a, b) => a + b, 0)).toBe(40);
    expect(r.a).toBeGreaterThan(r.c);
    expect(r.co).toBe(1);
  });
});

describe('텍스트 검사', () => {
  it.each(['성공할 수도 있다', '운영이 가능하다', '도입을 고려하고 있다', '조건에 동의한다'])('금지 표현 "%s" 탐지', (t) => {
    expect(findForbiddenPhrases(t).length).toBe(1);
  });
  it('정상 문장은 통과', () => expect(findForbiddenPhrases('채용 협력 기업 20곳을 확보하겠습니다.')).toEqual([]));
  it('내부 문구 혼입', () => {
    expect(findInternalPhrases('1줄\n수치 확인 필요').map((h) => h.line)).toEqual([2]);
    expect(findInternalPhrases('값 입력 필요')).toHaveLength(1);
  });
  it('마스킹 검사와 제안', () => {
    expect(maskName('김철수')).toBe('김**');
    const h = findUnmaskedNames('센터장 김철수, 부장 김**', ['김철수']);
    expect(h).toHaveLength(1); expect(h[0].suggestion).toContain('김**');
  });
  it('미확인 카드에 기댄 확정 문장 탐지 (T03)', () => {
    const cards = [{ id: 'CARD-NET-001', status: 'unconfirmed' as const }, { id: 'CARD-PER-001', status: 'confirmed' as const }];
    const hit = findDefiniteClaims({ content: '채용 협력 기업 12곳을 확보했습니다.', cardIds: ['CARD-NET-001'] }, cards);
    expect(hit).toHaveLength(1);
    expect(findDefiniteClaims({ content: '채용 협력 기업 12곳을 확보하겠습니다.', cardIds: ['CARD-NET-001'] }, cards)).toHaveLength(0);
    expect(findDefiniteClaims({ content: '컨설턴트 52명을 보유하고 있습니다.', cardIds: ['CARD-PER-001'] }, cards)).toHaveLength(0);
  });
});

describe('조견표·요구 대응·테마 추적', () => {
  const reqs: Requirement[] = [
    { id: 'REQ-001', text: 'a', rfpRef: null, level: '필수', pageIds: [], source: 'sample' },
    { id: 'REQ-002', text: '관광인 홈페이지 개선방안', rfpRef: null, level: '필수', pageIds: [], source: 'sample' },
    { id: 'REQ-003', text: 'c', rfpRef: null, level: '우대', pageIds: [], source: 'sample' },
  ];
  const pages = [{ id: 'P01', reqIds: ['REQ-001'], evalItemId: 'EV-1' }];
  it('대응 없는 필수 요구 id (R04)', () => expect(findUncoveredRequirements(reqs, pages)).toEqual(['REQ-002']));
  it('조견표: 누락이 맨 위, 대응률', () => {
    const c = buildCrosswalk(items, reqs, pages);
    expect(c.reqRows[0].reqId).toBe('REQ-002'); expect(c.coveragePct).toBe(50);
    expect(c.evalRows.find((r) => r.evalItemId === 'EV-1')!.pageIds).toEqual(['P01']);
  });
  it('고배점 페이지 테마 누락 경고 (S05)와 세 구역 확인', () => {
    const outline: OutlineEntry[] = [
      { id: 'P02', chapter: '', title: '비전', kind: 'body', pages: 1, role: 'vision' },
      { id: 'P03', chapter: '', title: '신규사업', kind: 'body', pages: 4, evalItemId: 'EV-1' },
      { id: 'P04', chapter: '', title: '사업관리', kind: 'body', pages: 4, evalItemId: 'EV-2' },
      { id: 'P05', chapter: '', title: '맺음말', kind: 'body', pages: 1, role: 'closing' },
    ];
    const pg = [
      { id: 'P02', title: '비전', themeIds: ['WT-A'] },
      { id: 'P03', title: '신규사업', evalItemId: 'EV-1', themeIds: ['WT-A'] },
      { id: 'P04', title: '사업관리', evalItemId: 'EV-2', themeIds: [] },
      { id: 'P05', title: '맺음말', themeIds: [] },
    ];
    const t = trackThemes(pg, outline, [{ id: 'WT-A', selected: true }], items);
    expect(t.warnings).toHaveLength(1); expect(t.warnings[0]).toContain('P04');
    expect(t.zones[0].missingZones).toEqual(['맺음말']);
  });
});

describe('모의 평가·종료 판정', () => {
  it('등급 변화 화살표', () => {
    expect(compareGrade('보통', '우수')).toBe('up'); expect(compareGrade('우수', '우수')).toBe('same'); expect(compareGrade('우수', '보통')).toBe('down');
  });
  it('두 구간 이상 차이면 불안정 (S07)', () => {
    expect(isUnstable([{ evalItemId: 'a', grade: '매우우수' }, { evalItemId: 'b', grade: '우수' }], [{ evalItemId: 'a', grade: '보통' }, { evalItemId: 'b', grade: '매우우수' }])).toEqual(['a']);
  });
  it('종료 기준 5개', () => {
    const ok = exitCriteria({ reqCoveragePct: 100, ruleViolations: 0, nonQuantGrades: ['우수', '매우우수'], highOpen: 0, unconfirmedDefinite: 0, rehearsalOpen: 0 });
    expect(ok.every((c) => c.passed)).toBe(true);
    const bad = exitCriteria({ reqCoveragePct: 90, ruleViolations: 2, nonQuantGrades: ['보통'], highOpen: 1, unconfirmedDefinite: 1, rehearsalOpen: 1 });
    expect(bad.every((c) => !c.passed)).toBe(true);
  });
});

describe('다음 할 일 우선순위 (FE-17)', () => {
  const none = { disqualifyRisks: 0, undecided: [], unconfirmedQualCards: 0, highOpen: 0, incompleteHighPages: 0 };
  it('규칙 순서를 따른다', () => {
    expect(nextAction({ ...none, disqualifyRisks: 1, undecided: ['G1'], highOpen: 3 }).kind).toBe('risk');
    expect(nextAction({ ...none, undecided: ['G1'], unconfirmedQualCards: 2 }).kind).toBe('decision');
    expect(nextAction({ ...none, unconfirmedQualCards: 2, highOpen: 3 }).kind).toBe('card');
    expect(nextAction({ ...none, highOpen: 3, incompleteHighPages: 1 }).kind).toBe('comment');
    expect(nextAction({ ...none, incompleteHighPages: 1 }).kind).toBe('page');
    expect(nextAction(none).kind).toBe('other');
  });
});

describe('날짜', () => {
  const now = new Date('2026-12-04T09:00:00');
  it('마감 7일 이내는 임박', () => {
    expect(isImminent('2026-12-10', now)).toBe(true); expect(isImminent('2026-12-12', now)).toBe(false); expect(isImminent('2026-12-01', now)).toBe(false);
  });
  it('기준일 12개월 경과', () => {
    expect(isStale('2025-11', now)).toBe(true); expect(isStale('2026-01', now)).toBe(false);
  });
});

import { pageStatus, themeComplete, programStructure, highScoreIds, themeAllPass } from './rules';
describe('페이지·테마·신규사업 구조', () => {
  it('고배점은 상위 2개 비계량', () => expect(highScoreIds(items)).toEqual(['EV-1', 'EV-2']));
  it('헤드·요구대응·테마가 비면 미완성', () => {
    expect(pageStatus({ head: '', reqIds: ['R'], themeIds: ['A'], evalItemId: 'EV-1' }).missing).toEqual(['헤드 메시지']);
    expect(pageStatus({ head: 'x', reqIds: [], themeIds: ['A'], evalItemId: 'EV-1' }).complete).toBe(false);
    expect(pageStatus({ head: 'x', reqIds: [], themeIds: ['A'] }).complete).toBe(true);
  });
  it('테마 5칸 중 증빙이 비면 완성 아님', () => {
    const t = { hotButtonId: 'HB-1', cardIds: ['C'], how: 'h', benefit: 'b', kpiIds: ['K'], evidence: '' };
    expect(themeComplete(t).missing).toEqual(['증빙']);
    expect(themeComplete({ ...t, evidence: 'e' }).complete).toBe(true);
  });
  it('신규사업 예산·KPI가 비면 필수 구조 누락 (R06)', () => {
    const p = { hotButtonId: 'HB', name: 'n', definition: 'd', target: 't', content: 'c', cardIds: ['C'], clientResources: 'r', budget: [], schedule: 's', kpiIds: [], indicatorContribution: 'i', risks: 'k' };
    expect(programStructure(p)).toEqual(['예산', 'KPI']);
  });
  it('검증 4문항 모두 통과해야 통과', () => {
    const c = (r: 'pass' | 'fail') => ({ key: 'unique' as const, label: '', result: r, reason: '' });
    expect(themeAllPass({ checks: [c('pass'), c('pass'), c('pass'), c('pass')] })).toBe(true);
    expect(themeAllPass({ checks: [c('fail'), c('pass'), c('pass'), c('pass')] })).toBe(false);
  });
});

describe('nextAction 미확인 카드 안내', () => {
  const base = { disqualifyRisks: 0, undecided: [], unconfirmedQualCards: 1, highOpen: 0, incompleteHighPages: 0 };
  it('카드 id를 문구에 넣고 프로파일 화면에서 그 카드를 강조하는 경로를 준다', () => {
    const n = nextAction({ ...base, unconfirmedQualCardIds: ['CARD-PER-002'] });
    expect(n.label).toContain('CARD-PER-002'); expect(n.route).toBe('/profile?focus=CARD-PER-002');
  });
  it('id가 없으면 기존 경로로 둔다', () => { expect(nextAction(base).route).toBe('/profile'); });
});
