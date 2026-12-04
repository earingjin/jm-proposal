import { useMemo } from 'react';
import type { CapabilityCard, DecisionState } from '@jm/shared';
import { useGet } from '../api/hooks';
import { CardStatusChip } from './ui';

/** 이 입찰에서 쓸 수 있는 카드(사용 금지·G2 제외 카드는 뺀다) */
export function useUsableCards(bidId: string) {
  const cards = useGet<CapabilityCard[]>('/profile/cards');
  const st = useGet<DecisionState>(`/bids/${bidId}/decisions`);
  const usable = useMemo(() => (cards.data ?? []).filter((c) => c.status !== 'banned' && !(st.data?.excludedCardIds ?? []).includes(c.id)), [cards.data, st.data]);
  return { all: cards.data ?? [], usable, excluded: st.data?.excludedCardIds ?? [] };
}

/** 카드 여러 개를 고르는 목록. 미확인 카드는 「확인 필요」 표시와 함께 보인다. */
export function CardChooser({ cards, value, onChange, disabled, label }: { cards: CapabilityCard[]; value: string[]; onChange: (v: string[]) => void; disabled?: boolean; label: string }) {
  return (
    <div className="col" role="group" aria-label={label} style={{ maxHeight: 180, overflow: 'auto', gap: 4 }}>
      {cards.map((c) => (
        <label key={c.id} className="row small" style={{ alignItems: 'flex-start' }}>
          <input type="checkbox" disabled={disabled} checked={value.includes(c.id)} onChange={(e) => onChange(e.target.checked ? [...value, c.id] : value.filter((x) => x !== c.id))} />
          <span><strong>{c.id.replace('CARD-', '')}</strong> <CardStatusChip status={c.status} /> {c.claim}</span>
        </label>
      ))}
    </div>
  );
}
