// 9.7 평가·보강·제출 (BE-10 ~ BE-16)
import fs from 'node:fs';
import type { BidResult, CapabilityCard, DecisionKind, DecisionRequest, ExportFile, Rehearsal } from '@jm/shared';
import { type BidDB, atomicWrite, now } from './store';
import { HttpError, bad, check, conflict, notFound } from './http';
import { exitCriteriaFor, latestRound } from './logic';
import { buildExport, checkBeforeExport } from './export';
import type { RouteEnv } from './routes';

export function registerReviewRoutes({ r, s, bidOf, open, touch, need }: RouteEnv) {
  // ----- 검사 회차 -----
  r.get('/bids/:bidId/reviews', ({ params }) => bidOf(params.bidId).rounds.map((x) => ({ round: x.round, createdAt: x.createdAt, violations: x.violations.length, expertChecked: x.expertChecked, source: x.source })));
  r.get('/bids/:bidId/reviews/:round', ({ params }) => { const x = bidOf(params.bidId).rounds.find((y) => y.round === Number(params.round)); if (!x) throw notFound('회차'); return x; });
  r.post('/bids/:bidId/reviews/:round/expert-check', ({ params, body }) => {
    const b = open(bidOf(params.bidId)); const x = b.rounds.find((y) => y.round === Number(params.round)); if (!x) throw notFound('회차');
    x.expertChecked = !!body.checked; x.expertNote = String(body.note ?? ''); touch(b); return x;
  });

  // ----- 검토 의견 (BE-12) -----
  r.get('/bids/:bidId/comments', ({ params }) => bidOf(params.bidId).comments);
  r.patch('/bids/:bidId/comments/:commentId', ({ params, body }) => {
    const b = open(bidOf(params.bidId)); const c = b.comments.find((x) => x.id === params.commentId); if (!c) throw notFound('의견');
    if (body.status !== undefined) {
      if (!['미처리', '채택', '수정', '기각'].includes(body.status)) throw bad('처리 결과가 올바르지 않습니다');
      if (body.status !== '미처리' && !String(body.reason ?? '').trim()) throw bad('처리 이유를 입력하세요', { reason: '이유가 필요합니다' });
      c.status = body.status; c.reason = String(body.reason ?? '');
      if (body.status === '미처리' || body.status === '기각') c.applied = false;
    }
    if (body.applied !== undefined) { if (c.status !== '채택' && c.status !== '수정') throw bad('채택한 의견만 페이지에 반영할 수 있습니다'); c.applied = !!body.applied; }
    touch(b); return c;
  });
  r.get('/bids/:bidId/exit-criteria', ({ params }) => exitCriteriaFor(s, bidOf(params.bidId)));

  // ----- 리허설 (BE-13) -----
  const rehearsalView = (b: BidDB) => {
    const x = b.rehearsal; if (!x) return null;
    const stalePages = x.script.filter((sc) => (b.pages.find((p) => p.id === sc.pageId)?.version ?? 0) !== x.scriptBasedOn[sc.pageId]).map((sc) => sc.pageId);
    return { ...x, state: stalePages.length ? '최신 아님' : '최신', stalePages, canRestore: !!b.rehearsalPrev };
  };
  r.get('/bids/:bidId/rehearsal', ({ params }) => rehearsalView(bidOf(params.bidId)));
  r.put('/bids/:bidId/rehearsal', ({ params, body }) => {
    const b = open(bidOf(params.bidId)); need(b.rehearsal, '리허설 원고'); check(body, { script: 'array', qa: 'array', practice: 'array' });
    const x = body as Rehearsal;
    for (const pr of x.practice) if (pr.registered && !b.comments.some((c) => c.id === `CM-RH-${pr.id}`)) b.comments.push({ id: `CM-RH-${pr.id}`, round: b.rounds.length || 1, source: '리허설', pageId: pr.pageId, severity: '중간', problem: `리허설에서 막힌 곳: ${pr.note}`, direction: '본문을 보강하거나 원고를 고친다', status: '미처리', reason: '', applied: false });
    const { state: _a, stalePages: _b, canRestore: _c, ...clean } = x as Rehearsal & { state?: string; stalePages?: string[]; canRestore?: boolean }; void _a; void _b; void _c;
    b.rehearsal = { ...clean, scriptBasedOn: b.rehearsal!.scriptBasedOn, source: 'human' }; touch(b); return rehearsalView(b);
  });
  r.post('/bids/:bidId/rehearsal/restore', ({ params }) => { // 9장 외 추가: 이전 원고 되돌리기 (T07)
    const b = open(bidOf(params.bidId)); if (!b.rehearsalPrev) throw conflict('NOT_READY', '되돌릴 이전 원고가 없습니다');
    const cur = b.rehearsal; b.rehearsal = b.rehearsalPrev; b.rehearsalPrev = cur; touch(b); return rehearsalView(b);
  });

  // ----- 결정 (BE-14) -----
  r.get('/bids/:bidId/decisions', ({ params }) => bidOf(params.bidId).decisions);
  r.post('/bids/:bidId/decisions', ({ params, body }) => {
    const b = open(bidOf(params.bidId)); const q = body as DecisionRequest;
    { const f: Record<string, string> = {}; if (!String(q?.decider ?? '').trim()) f.decider = '결정자를 입력하세요'; if (!String(q?.reason ?? '').trim()) f.reason = '이유를 입력하세요'; if (Object.keys(f).length) throw bad('결정자와 이유를 입력하세요', f); }
    check(body, { kind: ['G1', 'G2', 'G3', 'G4', 'G5'], result: ['승인', '보류', '반려'], decider: 'string', reason: 'string', content: 'string?', costConfirmed: 'boolean?' }, '결정 종류·결과·결정자·이유는 필수입니다');
    if (q.sub !== undefined && !['제출', '발표'].includes(q.sub)) throw bad('sub는 제출 또는 발표여야 합니다', { sub: '제출 또는 발표' });
    if (q.kind === 'G4' && q.result === '승인' && !q.costConfirmed) throw bad('「실제 원가·투입 확약 확인」 체크 없이 G4를 승인할 수 없습니다', { costConfirmed: '확인이 필요합니다' });
    if (q.kind === 'G5') {
      if (!q.sub) throw bad('G5는 제출·발표 승인을 따로 받습니다', { sub: '제출 또는 발표를 고르세요' });
      if (q.result === '승인') {
        const cur = b.decisions.current; const miss = (['G1', 'G3', 'G4'] as const).filter((k) => cur[k]?.result !== '승인' || b.decisions.recheck.includes(k));
        if (miss.length) throw conflict('PRECONDITION', `G5 승인 전에 ${miss.join('·')}이(가) 승인 상태여야 합니다`, { missing: miss });
        const ec = exitCriteriaFor(s, b);
        if (!ec.allPassed) throw conflict('PRECONDITION', `반복 종료 기준을 모두 통과해야 G5를 승인할 수 있습니다 (미통과: ${ec.criteria.filter((c) => !c.passed).map((c) => c.label).join(' / ')})`, { criteria: ec.criteria.filter((c) => !c.passed) });
      }
    }
    const ver = `판 ${Object.values(b.history).reduce((n, h) => n + h.length, 0)}`;
    const dec = { id: s.nextId('DEC'), kind: q.kind, sub: q.sub, result: q.result, decider: q.decider.trim(), reason: q.reason.trim(), content: q.content, targetVersion: ver, decidedAt: now() };
    b.decisions.history.push(dec); // 추가만 한다. 기존 기록을 고치거나 지우는 API는 없다
    if (q.kind === 'G5') { if (q.sub === '제출') b.decisions.g5.submit = dec; else b.decisions.g5.present = dec; b.decisions.current.G5 = dec; if (b.decisions.g5.submit && b.decisions.g5.present) b.decisions.recheck = b.decisions.recheck.filter((k) => k !== 'G5'); }
    else { b.decisions.current[q.kind as DecisionKind] = dec; b.decisions.recheck = b.decisions.recheck.filter((k) => k !== q.kind); }
    if (q.kind === 'G2' && q.content) {
      try {
        const m = JSON.parse(q.content) as { adopt: string[]; exclude: string[]; hold: string[] };
        b.decisions.excludedCardIds = [...new Set([...b.decisions.excludedCardIds.filter((x) => !m.adopt.includes(x) && !m.hold.includes(x)), ...m.exclude])]; b.decisions.heldCardIds = m.hold;
        b.matrix?.forEach((c) => { c.cardIds = c.cardIds.filter((x) => !b.decisions.excludedCardIds.includes(x)); }); b.themes?.forEach((t) => { t.cardIds = t.cardIds.filter((x) => !b.decisions.excludedCardIds.includes(x)); });
      } catch { /* 일괄 처리 정보 없음 */ }
    }
    touch(b); return b.decisions;
  });

  // ----- 출력 (BE-15) -----
  const exportName = (b: BidDB, kind: ExportFile['kind'], ext: string, review: boolean) => `${b.bid.name.slice(0, 20)}_${{ pptx: '제안서', docx: '제안서', crosswalk: '조견표', script: '발표원고' }[kind]}${review ? '_검토용' : ''}.${ext}`;
  const staleOf = (b: BidDB, e: ExportFile) => Object.entries(e.basedOnVersions).some(([id, v]) => (b.pages.find((p) => p.id === id)?.version ?? v) > v);
  r.get('/bids/:bidId/exports', ({ params }) => { const b = bidOf(params.bidId); return b.exports.map((e) => ({ ...e, stale: staleOf(b, e) })).reverse(); });
  r.post('/bids/:bidId/exports', async ({ params, body }) => {
    const b = open(bidOf(params.bidId)); check(body, { kind: ['pptx', 'docx', 'crosswalk', 'script'] });
    if (!b.pages.length) throw conflict('NOT_READY', '초안이 없습니다');
    const chk = checkBeforeExport(b);
    if (chk.masked.length || chk.internal.length) throw new HttpError(409, 'EXPORT_BLOCKED', `출력을 멈췄습니다: 마스킹되지 않은 성명 ${chk.masked.length}건, 본문에 남은 내부 문구 ${chk.internal.length}건. 고친 뒤 다시 출력하세요`, chk);
    const g5 = b.decisions.g5.submit?.result === '승인' && b.decisions.g5.present?.result === '승인' && !b.decisions.recheck.includes('G5');
    const review = !g5; const built = await buildExport(body.kind, b, review);
    const vers = Object.fromEntries(b.pages.map((p) => [p.id, p.version]));
    const f: ExportFile = { id: s.nextId('EXP'), kind: body.kind, fileName: exportName(b, body.kind, built.ext, review), createdAt: now(), basedOn: `판 합계 ${Object.values(vers).reduce((a, c) => a + c, 0)}`, review, basedOnVersions: vers };
    atomicWrite(s.bidPath(b, 'out', `${f.id}_${f.fileName}`), built.data);
    b.exports.push(f); touch(b); return f;
  });
  r.get('/bids/:bidId/exports/:fileId', ({ params }) => {
    const b = bidOf(params.bidId); const f = b.exports.find((x) => x.id === params.fileId); if (!f) throw notFound('출력물');
    const mime = f.fileName.endsWith('.pptx') ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation' : f.fileName.endsWith('.docx') ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'text/csv; charset=utf-8';
    return { file: { name: f.fileName, mime, data: fs.readFileSync(s.bidPath(b, 'out', `${f.id}_${f.fileName}`)) } };
  });

  // ----- 결과 학습 (BE-16, P2) -----
  r.get('/bids/:bidId/result', ({ params }) => bidOf(params.bidId).result);
  r.post('/bids/:bidId/result', ({ params, body }) => {
    const b = open(bidOf(params.bidId)); const q = body as BidResult; const f: Record<string, string> = {};
    if (!['수주', '실주', '미정'].includes(q.outcome)) f.outcome = '결과를 고르세요';
    if (q.outcome !== '미정') { if (q.score === undefined || Number.isNaN(q.score)) f.score = '기술평가 점수를 입력하세요'; if (!String(q.feedback ?? '').trim()) f.feedback = '심사의견을 입력하세요'; }
    if (Object.keys(f).length) throw bad('결과·점수·심사의견을 입력하세요', f);
    b.result = { ...q, scores: q.scores ?? {}, newCards: q.newCards ?? [] };
    if (q.outcome !== '미정') {
      b.bid.closed = true;
      const base = `knowledge/lessons/${b.dir}_${now().slice(0, 10)}`;
      s.writeJson(`${base}.json`, { bid: b.bid.name, date: now(), ...b.result });
      atomicWrite(s.p(`${base}.md`), `# ${b.bid.name} — 결과 학습 (${now().slice(0, 10)})\n\n- 결과: ${q.outcome}\n- 기술평가 점수: ${q.score ?? '-'}\n\n## 심사의견\n${q.feedback}\n\n## 교훈\n${q.lessons ?? ''}\n`);
    }
    touch(b); return { result: b.result, closed: !!b.bid.closed };
  });
  r.post('/bids/:bidId/result/cards', ({ params, body }) => {
    const b = bidOf(params.bidId); const text = String(body.claim ?? '').trim(); if (!text) throw bad('카드로 등록할 내용을 입력하세요');
    const n = s.cards.filter((c) => c.id.startsWith('CARD-RES-')).reduce((m, c) => Math.max(m, Number(c.id.split('-')[2])), 0) + 1;
    const c: CapabilityCard = { id: `CARD-RES-${String(n).padStart(3, '0')}`, type: '성과', areaId: s.areas[0]?.id ?? '', claim: text, entity: 'JM', asOf: now().slice(0, 7), evidenceLoc: `${b.bid.name} 결과 학습`, status: 'unconfirmed', usage: '일반 경험', externalAiAllowed: true, source: 'human', updatedAt: now(), updatedBy: '사람 입력' };
    s.cards.push(c); if (b.result) b.result.newCards.push(c.id); s.persistProfile(); s.persist(b); return c;
  });
  r.get('/bids/:bidId/result/compare', ({ params }) => { // 모의 평가 마지막 회차와 실제 점수의 항목별 차이
    const b = bidOf(params.bidId); const last = need(latestRound(b), '모의 평가 회차'); const res = need(b.result, '입찰 결과');
    return last.mockEval.map((m) => {
      const [hi, lo] = m.scoreRange.split('~').map(Number); const mid = Number.isFinite(hi) && Number.isFinite(lo) ? (hi + lo) / 2 : null; const actual = res.scores[m.evalItemId] ?? null;
      return { evalItemId: m.evalItemId, name: b.analysis?.evalItems.find((e) => e.id === m.evalItemId)?.name ?? m.evalItemId, predictedGrade: m.grade, predictedRange: m.scoreRange, predictedMid: mid, actual, diff: mid !== null && actual !== null ? Math.round((actual - mid) * 100) / 100 : null };
    });
  });
}
