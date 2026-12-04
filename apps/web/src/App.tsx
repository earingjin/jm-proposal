import { useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import type { BidListItem } from '@jm/shared';
import { useGet } from './api/hooks';
import { config } from './config';
import { CardProvider } from './components/refs';
import { Icon, Modal } from './components/ui';
import DevPanel from './components/DevPanel';
import Home from './pages/Home';
import BidLayout from './pages/BidLayout';
import Overview from './pages/Overview';
import { screenRoutes } from './pages/screens';
import ProfilePage from './pages/ProfilePage';

function Header() {
  const loc = useLocation();
  const nav = useNavigate();
  const bids = useGet<BidListItem[]>('/bids');
  const [dev, setDev] = useState(false);
  const bidId = /^\/bids\/([^/]+)/.exec(loc.pathname)?.[1];
  return (
    <header className="header">
      <div className="header-in">
        <Link to="/" className="logo" aria-label="제이엠커리어 제안 워크스페이스 홈"><img src="/jm-symbol.png" alt="" /><span className="wm"><b>제이엠커리어</b><i>JM CAREER</i></span><span className="sub">제안 워크스페이스</span></Link>
        <nav className="nav" aria-label="주 메뉴">
          <NavLink to="/" end className={({ isActive }) => (isActive ? 'active' : '')}><Icon name="home" /> 홈</NavLink>
          <NavLink to="/profile" className={({ isActive }) => (isActive ? 'active' : '')}><Icon name="user" /> 역량 프로파일</NavLink>
        </nav>
        <select aria-label="입찰 선택" value={bidId ?? ''} onChange={(e) => e.target.value && nav(`/bids/${e.target.value}`)} style={{ width: 280 }}>
          <option value="">입찰 선택…</option>
          {(bids.data ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <span className="right" />
        <span className={`mode-badge ${config.apiMode}`} data-testid="mode-badge" title="환경 설정(.env)의 VITE_API_MODE로 바꿉니다">{config.apiMode === 'mock' ? '목업' : '실제'}</span>
        <button className="btn sm" onClick={() => setDev(true)}><Icon name="settings" size={16} /> 설정</button>
      </div>
      {dev && <Modal title="설정" onClose={() => setDev(false)} wide>
        <p className="small muted">API 모드: <strong>{config.apiMode === 'mock' ? '목업(픽스처)' : '실제 서버'}</strong> — 바꾸려면 <code>apps/web/.env</code>의 <code>VITE_API_MODE</code>를 수정하고 다시 실행하세요.</p>
        {config.apiMode === 'mock' ? <DevPanel bidId={bidId} /> : <p>실제 API 모드입니다.</p>}
      </Modal>}
    </header>
  );
}

export default function App() {
  const loc = useLocation();
  const nav = useNavigate();
  // 새로고침·재접속 뒤에도 마지막으로 연 입찰과 화면으로 돌아온다 (세션당 한 번)
  useEffect(() => {
    const last = localStorage.getItem('jm-last-route');
    if (loc.pathname === '/' && last && !sessionStorage.getItem('jm-booted')) nav(last, { replace: true });
    sessionStorage.setItem('jm-booted', '1');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <CardProvider>
      <Header />
      <Routes>
        <Route path="/" element={<div className="container"><Home /></div>} />
        <Route path="/profile" element={<div className="container"><ProfilePage /></div>} />
        <Route path="/bids/:bidId" element={<BidLayout />}>
          <Route index element={<Overview />} />
          {screenRoutes.map((r) => <Route key={r.path} path={r.path} element={r.element} />)}
        </Route>
        <Route path="*" element={<div className="container"><div className="state-box">페이지를 찾을 수 없습니다. <Link to="/">홈으로</Link></div></div>} />
      </Routes>
    </CardProvider>
  );
}
