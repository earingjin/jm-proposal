// 9.4 역량 프로파일 (BE-05)
import type { CapabilityCard, CardStatusRequest, CardType } from '@jm/shared';
import { bad, check, conflict, notFound } from './http';
import { now } from './store';
import { similarPerformance } from './logic';
import type { RouteEnv } from './routes';

const CARD_TYPES: CardType[] = ['수행실적', '인프라', '인력', '프로그램', '인증', '네트워크', '성과', '연구'];
const PREFIX: Record<string, string> = { 수행실적: 'PER', 인프라: 'INF', 인력: 'STF', 프로그램: 'PRG', 인증: 'CRT', 네트워크: 'NET', 성과: 'RES', 연구: 'RSC' };

export function registerProfileRoutes({ r, s, bidOf }: RouteEnv) {
  const cardOf = (id: string) => { const c = s.cards.find((x) => x.id === id); if (!c) throw notFound('카드'); return c; };
  r.get('/profile/areas', () => s.areas);
  r.get('/profile/cards', ({ query }) => {
    let l = s.cards; const f = (k: string) => query.get(k);
    if (f('type')) l = l.filter((c) => c.type === f('type')); if (f('area')) l = l.filter((c) => c.areaId === f('area'));
    if (f('status')) l = l.filter((c) => c.status === f('status')); if (f('usage')) l = l.filter((c) => c.usage === f('usage')); if (f('entity')) l = l.filter((c) => c.entity === f('entity'));
    return l;
  });
  const validateCard = (b: Partial<CapabilityCard>, partial = false) => {
    const f: Record<string, string> = {};
    const req = (k: keyof CapabilityCard, msg: string) => { if (!partial || b[k] !== undefined) if (!String(b[k] ?? '').trim()) f[k] = msg; };
    req('claim', '주장 문장을 입력하세요'); req('asOf', '기준일(YYYY-MM)을 입력하세요'); req('areaId', '사업영역을 선택하세요');
    if (!partial && !CARD_TYPES.includes(b.type as CardType)) f.type = '유형을 선택하세요';
    if (b.asOf && !/^\d{4}-\d{2}$/.test(b.asOf)) f.asOf = 'YYYY-MM 형식이어야 합니다';
    if (b.areaId && !s.areas.some((a) => a.id === b.areaId)) f.areaId = '없는 사업영역입니다';
    if (b.type === '프로그램' && !partial && !b.programState) f.programState = '프로그램은 운영 상태(정식·시범·개발 중)가 필요합니다';
    if (b.entity === '관계사' && !String(b.entityName ?? '').trim()) f.entityName = '관계사 이름을 입력하세요';
    if (Object.keys(f).length) throw bad('입력값을 확인하세요', f);
  };
  r.post('/profile/cards', ({ body }) => {
    validateCard(body);
    const n = s.cards.filter((c) => c.id.startsWith(`CARD-${PREFIX[body.type]}-`)).reduce((m, c) => Math.max(m, Number(c.id.split('-')[2])), 0) + 1;
    // 새 카드는 항상 미확인. 요청에 상태가 들어 있어도 무시한다 (PRD 4.3)
    const c: CapabilityCard = { id: `CARD-${PREFIX[body.type]}-${String(n).padStart(3, '0')}`, type: body.type, areaId: body.areaId, claim: body.claim, entity: body.entity ?? 'JM', entityName: body.entityName, asOf: body.asOf, numbers: body.numbers, evidenceLoc: body.evidenceLoc ?? '', status: 'unconfirmed', usage: body.usage ?? '일반 경험', externalAiAllowed: body.externalAiAllowed ?? true, programState: body.programState, source: 'human', updatedAt: now(), updatedBy: '사람 입력' };
    s.cards.push(c); s.persistProfile(); return c;
  });
  const usagesOf = (id: string) => {
    const out: { bidId: string; bidName: string; kind: string; refId: string }[] = [];
    for (const b of s.bids.values()) {
      const add = (kind: string, refId: string) => out.push({ bidId: b.bid.id, bidName: b.bid.name, kind, refId });
      b.matrix?.forEach((m) => m.cardIds.includes(id) && add('매트릭스', m.evalItemId)); b.themes?.forEach((t) => t.cardIds.includes(id) && add('테마', t.id));
      b.pages.forEach((p) => p.cardIds.includes(id) && add('페이지', p.id)); b.fit?.items.forEach((i) => i.cardIds.includes(id) && add('적합도', i.key));
    }
    return out;
  };
  r.get('/profile/cards/:cardId', ({ params }) => { const c = cardOf(params.cardId); return { ...c, usages: usagesOf(c.id) }; });
  r.patch('/profile/cards/:cardId', ({ params, body }) => {
    const c = cardOf(params.cardId);
    const { status: _s, confirmedBy: _b, confirmedAt: _a, id: _i, source: _o, ...rest } = body; void _s; void _b; void _a; void _i; void _o; // 상태는 status API로만 바꾼다
    validateCard({ ...c, ...rest });
    Object.assign(c, rest, { updatedAt: now(), updatedBy: '사람 입력' }); s.persistProfile(); return c;
  });
  r.del('/profile/cards/:cardId', ({ params }) => {
    const c = cardOf(params.cardId); const u = usagesOf(c.id);
    if (u.length) throw conflict('IN_USE', '사용 중인 카드는 지울 수 없습니다. 대신 「사용 금지」로 바꾸세요', { usages: u });
    s.cards = s.cards.filter((x) => x.id !== c.id); s.persistProfile(); return { ok: true };
  });
  r.post('/profile/cards/:cardId/status', ({ params, body }) => {
    check(body, { status: ['confirmed', 'unconfirmed', 'banned'] });
    const c = cardOf(params.cardId); const q = body as CardStatusRequest;
    if (q.status === 'confirmed') {
      const f: Record<string, string> = {};
      if (!q.confirmedBy?.trim()) f.confirmedBy = '확인자를 입력하세요'; if (!q.confirmedAt?.trim()) f.confirmedAt = '확인일을 입력하세요'; if (!(q.evidenceLoc ?? c.evidenceLoc).trim()) f.evidenceLoc = '증빙 위치를 입력하세요';
      if (Object.keys(f).length) throw bad('「확인됨」으로 바꾸려면 확인자·확인일·증빙 위치가 필요합니다', f);
      Object.assign(c, { status: 'confirmed', confirmedBy: q.confirmedBy, confirmedAt: q.confirmedAt, evidenceLoc: q.evidenceLoc ?? c.evidenceLoc });
    } else { c.status = q.status; delete c.confirmedBy; delete c.confirmedAt; }
    c.updatedAt = now(); c.updatedBy = '사람 입력'; s.persistProfile(); return c;
  });
  r.get('/profile/conflicts', () => {
    const g = new Map<string, CapabilityCard[]>();
    for (const c of s.cards) { const m = /^(.+?):\s*(.+)$/.exec(c.numbers ?? ''); if (m && c.status !== 'banned') g.set(m[1].trim(), [...(g.get(m[1].trim()) ?? []), c]); }
    return [...g.entries()].filter(([, v]) => new Set(v.map((c) => c.numbers!.split(':')[1].trim())).size > 1).map(([key, v]) => ({ key, cardIds: v.map((c) => c.id), values: v.map((c) => c.numbers) }));
  });
  r.get('/profile/similar', ({ query }) => similarPerformance(s, query.get('bidId') ? bidOf(query.get('bidId')!) : undefined)); // 9장 외 추가: 유사실적 집계 (T02)
}
