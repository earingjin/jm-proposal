// 공통 데이터 모델 (PRD 4장). 프론트엔드·백엔드가 함께 지키는 계약.

export type Source = 'sample' | 'ai' | 'human';
export type Stamp = { updatedAt?: string; updatedBy?: string };

export interface RfpRef {
  file: string;
  printedPage: number | null; // 인쇄면 쪽수
  pdfPage: number | null; // PDF 물리 쪽수
  quote?: string; // 원문 인용
}

// ---------- 입찰 ----------
export type StageStatus = 'waiting' | 'active' | 'done' | 'recheck';
export interface Bid extends Stamp {
  id: string;
  name: string;
  client: string;
  rfpYear: number;
  deadline: string; // ISO date
  announceDate?: string;
  stage: 1 | 2 | 3 | 4;
  stageStatus: Record<'1' | '2' | '3' | '4', StageStatus>;
  isSample: boolean;
  closed?: boolean; // FE-18 결과 입력 후 잠금
  settings: BidSettings;
}
export interface BidSettings {
  bodyPageLimit: number; // 2026: 40
  excludePenalty: number; // -0.5
  newProgramBudgetLimit: number; // 천원, 2026: 15000
  fixedRatioCap: number; // %, 61
  minStaff: number; // 5
  minNonResidentHours: number; // 1500
  presentationMinutes: number;
  cutoffScore: number; // 76.5
  maskNames: string[]; // 마스킹 대상 인력 성명
}

export type SourceKind = 'RFP' | '공고문' | '과업지시서' | '메모' | '기타';
export type ExtractStatus = 'pending' | 'done' | 'partial' | 'failed';
export interface BidSource {
  id: string;
  fileName: string;
  kind: SourceKind;
  edition: string;
  pageCount: number | null;
  status: ExtractStatus;
  missingPages: number[];
  note?: string;
}

// ---------- 분석 ----------
export type ReqLevel = '필수' | '목표' | '우대';
export interface Requirement extends Stamp {
  id: string;
  text: string;
  rfpRef: RfpRef | null;
  level: ReqLevel;
  quantity?: string;
  evalItemId?: string;
  pageIds: string[];
  review?: 'ok' | 'check' | 'none';
  source: Source;
}
export interface HotButton extends Stamp {
  id: string;
  text: string;
  rfpRef: RfpRef | null;
  evalItemIds: string[];
  kpiIds: string[];
  source: Source;
}
export interface Grade { name: string; min: number; max: number }
export interface EvalItem extends Stamp {
  id: string;
  name: string;
  points: number;
  quantitative: boolean; // 계량(신용·유사실적)
  price?: boolean; // 입찰가격
  detail: string;
  grades: Grade[]; // 높은 등급부터
  penalty?: string;
  isNewThisYear?: boolean;
  rfpRef: RfpRef | null;
  source: Source;
}
export interface Kpi extends Stamp {
  id: string;
  name: string;
  target: string;
  formula: string;
  denominator: string;
  evidence: string;
  rfpRef: RfpRef | null;
  source: Source;
}
export type ChecklistState = 'met' | 'unmet' | 'check';
export interface ChecklistItem extends Stamp {
  id: string;
  kind: '자격' | '제출';
  text: string;
  rfpRef: RfpRef | null;
  state: ChecklistState;
  cardIds?: string[];
  source: Source;
}
export interface Analysis {
  purpose: { text: string; rfpRef: RfpRef | null; source: Source };
  hotButtons: HotButton[];
  checklists: ChecklistItem[];
  requirements: Requirement[];
  evalItems: EvalItem[];
  kpis: Kpi[];
  generatedAt?: string;
  diffs?: AnalysisDiff[]; // 재분석 때 사람이 고친 항목과 새 분석의 차이
  rules?: AnalysisRules; // 규칙 검사 기준값(RFP에서 읽은 값). 코드에 박지 않는다 (PRD 10장 확장성)
}
export interface AnalysisRules extends Partial<BidSettings> {
  taskQuantities?: { label: string; keyword: string; min: number; unit?: string }[]; // 과업 수량: 키워드 + 최소 횟수
  kickoffDays?: number; // 착수보고 기한(일)
  compareYears?: string; // 비교연도 예: 2024·2025
  periodYears?: number; // 실적 기간(년)
  facts?: { label: string; pattern: string; value: string }[]; // 본문 수치 일치 검사
}
export interface AnalysisDiff { kind: AnalysisKind; itemId: string; human: string; ai: string }
export type AnalysisKind = 'purpose' | 'hotButtons' | 'checklists' | 'requirements' | 'evalItems' | 'kpis';

// ---------- 역량 프로파일 ----------
export type CardType = '수행실적' | '인프라' | '인력' | '프로그램' | '인증' | '네트워크' | '성과' | '연구';
export type CardStatus = 'confirmed' | 'unconfirmed' | 'banned';
export type CardUsage = '적격·계량' | '일반 경험' | '참고';
export interface BusinessArea { id: string; name: string; details: string[]; rfpTypes: string }
export interface CapabilityCard extends Stamp {
  id: string;
  type: CardType;
  areaId: string;
  claim: string;
  entity: 'JM' | '관계사';
  entityName?: string;
  asOf: string; // YYYY-MM
  numbers?: string;
  evidenceLoc: string;
  status: CardStatus;
  usage: CardUsage;
  confirmedBy?: string;
  confirmedAt?: string;
  externalAiAllowed: boolean;
  programState?: '정식' | '시범' | '개발 중';
  source: Source;
}
export interface CardUsageRef { bidId: string; bidName: string; kind: '페이지' | '테마' | '매트릭스' | '적합도'; refId: string }

// ---------- 전략 ----------
export type FitResult = '충족' | '미충족' | '확인 필요' | '핵심' | '인접' | '신규' | '강함' | '보통' | '약함' | '가능' | '조건부' | '어려움' | '담당자 입력 필요' | string;
export interface FitItem { key: 'qualification' | 'area' | 'score' | 'lever' | 'burden' | 'competition'; label: string; result: FitResult; explanation: string; cardIds: string[] }
export interface Fit { items: FitItem[]; recommendation: '참여 추천' | '조건부 추천' | '참여 비추천'; recommendationNote: string; source: Source }

export type Strength = '강' | '보통' | '약' | '없음';
export type Verdict = '강점' | '보완' | '위험' | '보통';
export type SupplementMethod = '' | '파트너' | '신규 확보' | '계획 표현' | '추가 자료 요청';
export interface MatrixCell {
  evalItemId: string;
  cardIds: string[];
  strength: Strength;
  verdict: Verdict;
  note: string;
  supplement: SupplementMethod;
  source: Source;
}

export type ThemeVerdict = 'pass' | 'fail';
export interface ThemeCheck { key: 'unique' | 'evidence' | 'feasible' | 'explain'; label: string; result: ThemeVerdict; reason: string }
export interface WinTheme extends Stamp {
  id: string; // WT-A
  name: string;
  hotButtonId: string;
  cardIds: string[];
  how: string;
  benefit: string; // 문구
  kpiIds: string[];
  evidence: string;
  checks: ThemeCheck[];
  selected: boolean;
  source: Source;
}

export interface BudgetLine { id: string; name: string; amount: number; fixed: boolean }
export interface NewProgram extends Stamp {
  id: string;
  hotButtonId: string;
  name: string;
  definition: string;
  target: string;
  content: string;
  cardIds: string[];
  clientResources: string;
  budget: BudgetLine[];
  schedule: string;
  kpiIds: string[];
  kpiNote: string;
  indicatorContribution: string;
  risks: string;
  source: Source;
}
export interface OpsInputs { fixedRatio: number; staffCount: number; nonResidentHours: number }
export interface NewProgramsDoc { programs: NewProgram[]; ops: OpsInputs; limit: number }

// ---------- 작성 ----------
export type OutlineKind = 'cover' | 'toc' | 'divider' | 'final' | 'crosswalk' | 'body';
export interface OutlineEntry {
  id: string; // 페이지 id (P01)
  chapter: string;
  title: string;
  kind: OutlineKind;
  pages: number;
  evalItemId?: string;
  isLever?: boolean;
  role?: 'vision' | 'closing' | 'normal';
  tasks?: number; // 필수 과업 수
}
export interface Outline { entries: OutlineEntry[]; source: Source }
export interface Page extends Stamp {
  id: string;
  version: number;
  title: string;
  head: string;
  reqIds: string[];
  evalItemId?: string;
  content: string;
  cardIds: string[];
  kpiIds: string[];
  themeIds: string[];
  source: Source;
}
export interface PageVersion { version: number; savedAt: string; savedBy: string; head: string; content: string; restoredFrom?: number }
export interface PageSummary { id: string; version: number; title: string; head: string; status: 'complete' | 'incomplete'; evalItemId?: string; updatedAt?: string }

// ---------- 평가·보강 ----------
export type RuleGroup = '분량' | '인력' | '예산' | '과업 수량' | '기한' | '연도' | '표현' | '익명' | '요구 대응' | '수치 일치' | '문구 혼입';
export interface RuleViolation {
  id: string;
  group: RuleGroup;
  pageId?: string;
  line?: number;
  message: string;
  expected?: string;
  actual?: string;
  severity: '높음' | '중간' | '낮음';
}
export interface MockEvalRow {
  evalItemId: string;
  grade: string;
  scoreRange: string;
  reason: string;
  direction: string;
}
export interface ReviewRound {
  round: number;
  createdAt: string;
  violations: RuleViolation[];
  mockEval: MockEvalRow[];
  mockEvalRerun?: MockEvalRow[]; // 같은 초안 재채점 (S07)
  competitorStrongest: string[]; // 현 수행기관이라면 내세울 것
  competitorWeakest: string[]; // 우리 제안의 가장 약한 곳
  evidenceChecks: string[];
  expertChecked: boolean;
  expertNote: string;
  source: Source;
  aiPrediction?: boolean; // 모의 평가는 AI 예측이다 (표시 필수)
  unstable?: string[]; // 두 번 채점해 두 구간 이상 달라진 항목 (S07)
}
export type CommentSource = '모의 평가' | '경쟁사' | '근거 검증' | '규칙' | '리허설';
export type CommentStatus = '미처리' | '채택' | '수정' | '기각';
export interface ReviewComment {
  id: string;
  round: number;
  source: CommentSource;
  pageId: string;
  severity: '높음' | '중간' | '낮음';
  problem: string;
  direction: string;
  status: CommentStatus;
  reason: string;
  applied: boolean;
  ruleKey?: string; // 규칙 검사 위반의 중복 방지용 (분류:페이지)
}
export interface Rehearsal {
  scriptBasedOn: Record<string, number>; // pageId → 판
  script: { pageId: string; text: string; minutes: number; edited: boolean }[];
  limitMinutes: number;
  qa: { id: string; q: string; a: string; edited: boolean }[];
  practice: { id: string; pageId: string; note: string; registered: boolean }[];
  source: Source;
}

export type DecisionKind = 'G1' | 'G2' | 'G3' | 'G4' | 'G5';
export type DecisionResult = '승인' | '보류' | '반려';
export interface Decision {
  id: string;
  kind: DecisionKind;
  sub?: '제출' | '발표';
  result: DecisionResult;
  decider: string;
  reason: string;
  targetVersion: string; // 대상 판 요약
  content?: string;
  decidedAt: string;
}
export interface DecisionState {
  history: Decision[];
  current: Partial<Record<DecisionKind, Decision>>;
  recheck: DecisionKind[];
  g5: { submit?: Decision; present?: Decision };
  excludedCardIds: string[]; // G2 제외 카드
  heldCardIds: string[];
}

// ---------- 작업·출력·결과 ----------
export type JobKind = 'analyze' | 'fit' | 'strategy' | 'outline' | 'draft' | 'rewrite' | 'review' | 'rehearsal' | 'profile-extract';
export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'canceled';
export interface Job {
  id: string;
  kind: JobKind;
  bidId: string;
  status: JobStatus;
  message: string;
  startedAt: string;
  finishedAt?: string;
  progress?: number;
  error?: string;
  params?: Record<string, string>;
  warnings?: string[];
}
export type ExportKind = 'pptx' | 'docx' | 'crosswalk' | 'script';
export interface ExportFile { stale?: boolean; id: string; kind: ExportKind; fileName: string; createdAt: string; basedOn: string; review: boolean; basedOnVersions: Record<string, number> }
export interface BidResult {
  outcome: '수주' | '실주' | '미정';
  score?: number;
  scores: Record<string, number>;
  feedback: string;
  lessons: string;
  newCards: string[];
}

export interface ApiErrorBody { code: string; message: string; details?: unknown }

export interface AttentionItem { level: 'risk' | 'supplement' | 'other'; text: string; route: string }
export interface BidOverview {
  bid: Bid;
  next: { kind: string; label: string; route: string };
  attention: AttentionItem[];
  decisions: DecisionState;
  recentJobs: Job[];
  counts: { highOpen: number; incompleteHighPages: number; unconfirmedQualCards: number };
}
export interface Memo { text: string; updatedAt?: string }
export interface AppSettings { mode: 'mock' | 'real'; aiAdapter: string; bodyPageLimit: number; version: string }

export interface BidListItem extends Bid { nextLabel: string }
export interface ExitCriteriaResponse { criteria: import('./rules').ExitCriterion[]; allPassed: boolean; round: number | null; unresolvedHigh: number }
export interface CrosswalkResponse { crosswalk: import('./rules').Crosswalk; themes: import('./rules').ThemeTracking }
export interface JobRequest { kind: JobKind; pageId?: string; instruction?: string }
export interface DecisionRequest { kind: DecisionKind; sub?: '제출' | '발표'; result: DecisionResult; decider: string; reason: string; content?: string; costConfirmed?: boolean }
export interface CardStatusRequest { status: CardStatus; confirmedBy?: string; confirmedAt?: string; evidenceLoc?: string }
