import { Link, useLocation } from 'react-router-dom';
import { SCREENS } from '../routes';
import { useBid } from './BidLayout';

/** 아직 만들지 않은 화면의 자리. 404 대신 안내와 돌아갈 링크를 보여 준다. 화면을 구현하면 screens.tsx에서 이 자리를 실제 화면으로 바꾼다. */
export default function ComingSoon({ screenKey }: { screenKey: string }) {
  const { bidId } = useBid(); const loc = useLocation();
  const s = SCREENS.find((x) => x.key === screenKey);
  const label = s?.label ?? (screenKey === 'result' ? '결과 학습' : screenKey);
  return (
    <div className="state-box" role="status" data-coming-soon={screenKey}>
      <h2>「{label}」 화면은 아직 구현 전입니다</h2>
      <p className="muted small">이 화면은 개발 단계 순서에 따라 만드는 중입니다. 서버(API)는 이미 준비되어 있어 화면이 생기면 바로 연결됩니다.</p>
      <div className="row" style={{ justifyContent: 'center' }}>
        <button className="btn" onClick={() => window.history.back()}>← 이전 화면</button>
        <Link className="btn primary" to={`/bids/${bidId}`}>입찰 개요로</Link>
        <Link className="btn" to={`/bids/${bidId}/fit`}>적합도 화면으로</Link>
      </div>
      <p className="muted small mt1">{loc.pathname}</p>
    </div>
  );
}
