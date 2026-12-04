// 요청·AI 결과 형식 검증 (PRD BE-00, BE-03). 프론트·백엔드·AI 결과 반영이 같은 검사를 쓴다.
export type FieldErrors = Record<string, string>;
export type FieldSpec = 'string' | 'string?' | 'number' | 'number?' | 'boolean' | 'boolean?' | 'array' | 'array?' | 'object' | 'object?' | readonly string[];

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** spec: 'string'(필수, 공백 불가) / 'string?'(선택) / 'number' / 'array' / 'object' / 문자열 목록(열거형, 필수) */
export function validateFields(body: unknown, spec: Record<string, FieldSpec>): FieldErrors {
  const e: FieldErrors = {};
  if (!isObj(body)) return { _body: '요청 본문이 JSON 객체여야 합니다' };
  for (const [k, s] of Object.entries(spec)) {
    const v = body[k];
    const optional = !Array.isArray(s) && String(s).endsWith('?');
    if (v === undefined || v === null || v === '') { if (!optional) e[k] = '필수 항목입니다'; continue; }
    if (Array.isArray(s)) { if (!s.includes(v as string)) e[k] = `다음 중 하나여야 합니다: ${s.join(', ')}`; continue; }
    const t = String(s).replace('?', '');
    if (t === 'string') { if (typeof v !== 'string') e[k] = '문자열이어야 합니다'; else if (!v.trim() && !optional) e[k] = '비워 둘 수 없습니다'; }
    else if (t === 'number') { if (typeof v !== 'number' || !Number.isFinite(v)) e[k] = '숫자여야 합니다'; }
    else if (t === 'boolean') { if (typeof v !== 'boolean') e[k] = 'true/false여야 합니다'; }
    else if (t === 'array') { if (!Array.isArray(v)) e[k] = '배열이어야 합니다'; }
    else if (t === 'object') { if (!isObj(v)) e[k] = '객체여야 합니다'; }
  }
  return e;
}

// ----- AI 결과 형식(공유 계약) -----
const arr = (o: Record<string, unknown>, k: string, e: string[]) => { if (!Array.isArray(o[k])) e.push(`${k}: 배열이 필요합니다`); return (Array.isArray(o[k]) ? o[k] : []) as Record<string, unknown>[]; };
const needStr = (items: Record<string, unknown>[], path: string, keys: string[], e: string[]) => {
  items.forEach((it, i) => { if (!isObj(it)) { e.push(`${path}[${i}]: 객체가 필요합니다`); return; } for (const k of keys) if (typeof it[k] !== 'string' || !String(it[k]).trim()) e.push(`${path}[${i}].${k}: 문자열이 필요합니다`); });
};
export type ResultValidator = (x: unknown) => string[];
export const resultValidators: Record<string, ResultValidator> = {
  analysis(x) {
    const e: string[] = [];
    if (!isObj(x)) return ['결과가 객체가 아닙니다'];
    if (!isObj(x.purpose) || typeof x.purpose.text !== 'string') e.push('purpose.text: 문자열이 필요합니다');
    needStr(arr(x, 'hotButtons', e), 'hotButtons', ['id', 'text'], e);
    needStr(arr(x, 'requirements', e), 'requirements', ['id', 'text', 'level'], e);
    const ev = arr(x, 'evalItems', e); needStr(ev, 'evalItems', ['id', 'name'], e);
    ev.forEach((it, i) => { if (typeof it.points !== 'number') e.push(`evalItems[${i}].points: 숫자가 필요합니다`); if (!Array.isArray(it.grades)) e.push(`evalItems[${i}].grades: 배열이 필요합니다`); });
    needStr(arr(x, 'kpis', e), 'kpis', ['id', 'name'], e);
    needStr(arr(x, 'checklists', e), 'checklists', ['id', 'text', 'kind'], e);
    return e;
  },
  fit(x) {
    const e: string[] = [];
    if (!isObj(x)) return ['결과가 객체가 아닙니다'];
    const items = arr(x, 'items', e); needStr(items, 'items', ['key', 'label', 'result', 'explanation'], e);
    const keys = ['qualification', 'area', 'score', 'lever', 'burden', 'competition'];
    for (const k of keys) if (!items.some((i) => i.key === k)) e.push(`items: ${k} 항목이 없습니다`);
    items.forEach((it, i) => { if (!Array.isArray(it.cardIds)) e.push(`items[${i}].cardIds: 배열이 필요합니다`); });
    if (!['참여 추천', '조건부 추천', '참여 비추천'].includes(x.recommendation as string)) e.push('recommendation: 올바르지 않습니다');
    return e;
  },
  strategy(x) {
    const e: string[] = [];
    if (!isObj(x)) return ['결과가 객체가 아닙니다'];
    const m = arr(x, 'matrix', e); needStr(m, 'matrix', ['evalItemId', 'verdict', 'strength'], e);
    const t = arr(x, 'themes', e); needStr(t, 'themes', ['id', 'name'], e);
    if (!isObj(x.programs) || !Array.isArray((x.programs as Record<string, unknown>).programs)) e.push('programs.programs: 배열이 필요합니다');
    return e;
  },
  outline(x) {
    const e: string[] = [];
    if (!isObj(x)) return ['결과가 객체가 아닙니다'];
    const en = arr(x, 'entries', e); needStr(en, 'entries', ['id', 'title', 'kind'], e);
    en.forEach((it, i) => { if (typeof it.pages !== 'number') e.push(`entries[${i}].pages: 숫자가 필요합니다`); });
    return e;
  },
  draft(x) {
    const e: string[] = [];
    if (!isObj(x)) return ['결과가 객체가 아닙니다'];
    const p = arr(x, 'pages', e); needStr(p, 'pages', ['id', 'head', 'content'], e);
    p.forEach((it, i) => { for (const k of ['reqIds', 'cardIds', 'kpiIds', 'themeIds']) if (!Array.isArray(it[k])) e.push(`pages[${i}].${k}: 배열이 필요합니다`); });
    return e;
  },
  rewrite(x) {
    const e: string[] = [];
    if (!isObj(x)) return ['결과가 객체가 아닙니다'];
    if (typeof x.content !== 'string' || !x.content.trim()) e.push('content: 문자열이 필요합니다');
    if (x.head !== undefined && typeof x.head !== 'string') e.push('head: 문자열이어야 합니다');
    return e;
  },
  review(x) {
    const e: string[] = [];
    if (!isObj(x)) return ['결과가 객체가 아닙니다'];
    const me = arr(x, 'mockEval', e); needStr(me, 'mockEval', ['evalItemId', 'grade', 'reason', 'direction'], e);
    for (const k of ['competitorStrongest', 'competitorWeakest', 'evidenceChecks']) if (!Array.isArray(x[k])) e.push(`${k}: 배열이 필요합니다`);
    if (x.comments !== undefined) needStr(arr(x, 'comments', e), 'comments', ['pageId', 'problem', 'direction', 'severity', 'source'], e);
    return e;
  },
  rehearsal(x) {
    const e: string[] = [];
    if (!isObj(x)) return ['결과가 객체가 아닙니다'];
    const s = arr(x, 'script', e); needStr(s, 'script', ['pageId', 'text'], e);
    needStr(arr(x, 'qa', e), 'qa', ['id', 'q', 'a'], e);
    return e;
  },
  'profile-extract'(x) {
    const e: string[] = [];
    if (!isObj(x)) return ['결과가 객체가 아닙니다'];
    needStr(arr(x, 'cards', e), 'cards', ['type', 'areaId', 'claim', 'asOf'], e);
    return e;
  },
};
