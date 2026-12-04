// 내장 예시 어댑터: 2026 관광일자리센터 픽스처를 AI 결과처럼 돌려준다. 결과 출처는 항상 'sample' (PRD 0.2).
// 전체 흐름을 AI 없이 돌려 보거나 시험할 때 쓴다.
import * as fx from '@jm/fixtures';
import type { Analysis, MockEvalRow } from '@jm/shared';
import { clone } from '../store';
import type { AiAdapter, AiRequest } from './types';

const sleep = (ms: number, sig: AbortSignal) => new Promise<void>((res, rej) => { const t = setTimeout(res, ms); sig.addEventListener('abort', () => { clearTimeout(t); rej(new Error('작업이 취소되었습니다')); }, { once: true }); });
const GRADES = ['매우우수', '우수', '보통', '미흡', '매우미흡'];

export function fixtureAnalysis(): Analysis {
  const a = clone(fx.analysis);
  a.rules = {
    bodyPageLimit: fx.settings.bodyPageLimit, excludePenalty: fx.settings.excludePenalty, newProgramBudgetLimit: fx.settings.newProgramBudgetLimit, fixedRatioCap: fx.settings.fixedRatioCap,
    minStaff: fx.settings.minStaff, minNonResidentHours: fx.settings.minNonResidentHours,
    taskQuantities: [{ label: '취업·직무 특강', keyword: '특강', min: 10 }, { label: '취업멘토링', keyword: '멘토링', min: 8 }, { label: '매칭행사', keyword: '매칭(?:행사|데이)', min: 5 }],
    kickoffDays: 7, compareYears: '2024·2025', periodYears: 3,
    facts: [{ label: '2024년 취업자 수', pattern: '2024\\s*년\\s*취업자\\s*(?:수\\s*)?(\\d+)\\s*명', value: '258' }],
  };
  return a;
}

export const fixtureAdapter: AiAdapter = {
  name: 'fixture', resultSource: 'sample',
  async run(req: AiRequest) {
    req.onProgress('내장 예시 결과를 불러오는 중'); await sleep(Number(process.env.JM_FIXTURE_DELAY ?? 50), req.signal);
    switch (req.kind) {
      case 'analyze': return fixtureAnalysis();
      case 'fit': return clone(fx.fit);
      case 'strategy': return { matrix: clone(fx.matrix), themes: clone(fx.themes), programs: clone(fx.programs) };
      case 'outline': return clone(fx.outline);
      case 'draft': return { pages: clone(fx.pages), notes: clone(fx.notes) };
      case 'rewrite': { const p = fx.pages.find((x) => x.id === req.params.pageId); return { head: p?.head, content: p?.content ?? '' }; }
      case 'review': {
        const prev: MockEvalRow[] = req.params._prevMockEval ? JSON.parse(req.params._prevMockEval) : clone(fx.mockEval1);
        const edited = new Set<string>(req.params._edited ? JSON.parse(req.params._edited) : []);
        const mockEval = prev.map((r) => { const i = GRADES.indexOf(r.grade); const grade = edited.has(r.evalItemId) && i > 0 ? GRADES[i - 1] : r.grade; return { ...r, grade, scoreRange: '-', reason: grade !== r.grade ? `${r.reason} → 수정이 반영되어 등급이 올랐다` : r.reason }; });
        return {
          mockEval, competitorStrongest: clone(fx.round1.competitorStrongest), competitorWeakest: clone(fx.round1.competitorWeakest), evidenceChecks: [],
          comments: req.params._firstRound ? clone(fx.comments).map(({ id: _id, ...c }) => { void _id; return c; }) : [],
        };
      }
      case 'rehearsal': return clone(fx.rehearsal);
      case 'profile-extract': return { cards: clone(fx.cards) };
    }
  },
};
