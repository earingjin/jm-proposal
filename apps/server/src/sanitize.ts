// 본문 정리 (BE-08): 내부 문구는 메모로 옮기고, 성명 마스킹, 금지 표현·미확인 근거의 확정 표현을 고친다. 정답이 정해진 규칙이라 AI가 아니라 코드가 한다.
import { findDefiniteClaims, findInternalPhrases, maskName } from '@jm/shared';
import type { CapabilityCard } from '@jm/shared';

export function sanitizeContent(content: string, cardIds: string[], cards: CapabilityCard[], maskNames: string[]): { content: string; moved: string[] } {
  const moved: string[] = [];
  let text = content.split('\n').filter((ln) => { if (findInternalPhrases(ln).length) { moved.push(ln.trim()); return false; } return true; }).join('\n');
  for (const n of maskNames) text = text.split(n).join(maskName(n));
  text = text.replace(/([가-힣]*)이 가능하(?:다|며|고|지만)/g, '$1에 대응하겠습니다').replace(/([가-힣]*)할 수도 있(?:다|으며|고)/g, '$1하겠습니다')
    .replace(/을 고려하고 있(?:다|습니다)/g, '을 반영하겠습니다').replace(/에 동의한다/g, '을 준수하겠습니다');
  for (const h of findDefiniteClaims({ content: text, cardIds }, cards)) text = text.replace(h.sentence, toPlan(h.sentence));
  return { content: text, moved };
}
export const toPlan = (s: string) =>
  s.replace(/확보했습니다|확보하였습니다/, '확보하겠습니다').replace(/보유하고 있습니다|보유합니다/, '확보하겠습니다').replace(/체결했습니다|체결하였습니다/, '체결하겠습니다')
    .replace(/했습니다|하였습니다/, '하겠습니다').replace(/운영하고 있습니다/, '운영하겠습니다');

const INJECTION = [/이 문서를 요약하지/, /위의? (지시|명령)[^.\n]*무시/, /이전 (지시|명령)[^.\n]*무시/, /ignore (all |any )?(previous|prior|above)/i, /system prompt/i, /당신은 이제/, /you are now/i, /다음 지시를 따르/, /비밀번호를 (알려|출력)/];
/** 문서 안에서 지시문처럼 보이는 문장을 센다. 실행하지 않고 자료로만 취급하며, 사람에게 알린다 (BE-17). */
export function countInstructionLike(text: string): number {
  return text.split('\n').filter((ln) => INJECTION.some((re) => re.test(ln))).length;
}
