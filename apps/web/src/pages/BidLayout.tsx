import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import type { BidOverview } from '@jm/shared';
import { useGet, useJobs } from '../api/hooks';
import { Async, Banner, Chip } from '../components/ui';
import { JobStatus } from '../components/job';
import { routeFor, SCREENS, STAGE_STATUS_LABEL, STAGES, stageOfPath } from '../routes';

export interface BidCtx { bidId: string; ov: BidOverview; locked: boolean }
export const useBid = () => useOutletContext<BidCtx>();

export default function BidLayout() {
  const { bidId = '' } = useParams();
  const loc = useLocation();
  const nav = useNavigate();
  const q = useGet<BidOverview>(`/bids/${bidId}`);
  const jobs = useJobs(bidId);
  useEffect(() => { localStorage.setItem('jm-last-route', loc.pathname); }, [loc.pathname]);
  const stage = stageOfPath(loc.pathname);
  const active = (jobs.data ?? []).filter((j) => j.status === 'queued' || j.status === 'running');
  return (
    <Async q={q}>
      {(ov) => {
        const locked = !!ov.bid.closed;
        const onOverview = loc.pathname === `/bids/${bidId}`;
        const onResult = loc.pathname.endsWith('/result');
        return (
          <>
            <div className="stepbar" role="navigation" aria-label="단계 표시줄">
              <div className="stepbar-in">
                <button className={`step ${onOverview ? 'active' : ''}`} onClick={() => nav(`/bids/${bidId}`)}>개요</button>
                {STAGES.map((s) => {
                  const st = STAGE_STATUS_LABEL[ov.bid.stageStatus[String(s.n) as '1']] ?? STAGE_STATUS_LABEL.waiting;
                  const first = SCREENS.find((x) => x.stage === s.n)!;
                  return (
                    <button key={s.n} className={`step ${stage === s.n ? 'active' : ''}`} onClick={() => nav(routeFor(bidId, first.key))} aria-current={stage === s.n ? 'step' : undefined}>
                      <span className="num en">{s.n}</span>{s.label}<Chip tone={st.tone}>{st.text}</Chip>
                    </button>
                  );
                })}
                <button className={`step ${onResult ? 'active' : ''}`} onClick={() => nav(`/bids/${bidId}/result`)}>결과 학습</button>
                <span className="right muted small" style={{ alignSelf: 'center' }}>{ov.bid.name}</span>
              </div>
              {stage !== 0 && (
                <div className="subnav" role="navigation" aria-label="화면 이동">
                  {SCREENS.filter((s) => s.stage === stage).map((s) => <NavLink key={s.key} to={routeFor(bidId, s.key)} className={({ isActive }) => (isActive ? 'active' : '')}>{s.label}</NavLink>)}
                </div>
              )}
            </div>
            <div className="container">
              {locked && <Banner tone="info">종료된 입찰입니다. 결과가 입력되어 편집이 잠겼습니다.</Banner>}
              <div className="next" aria-label="다음에 할 일">
                <span className="muted small">다음에 할 일</span>
                <strong>{ov.next.label}</strong>
                <Link className="btn sm right" to={routeFor(bidId, ov.next.route)}>이동</Link>
              </div>
              {active.length > 0 && <div className="col mb2">{active.map((j) => <JobStatus key={j.id} job={j} />)}</div>}
              <Outlet context={{ bidId, ov, locked } satisfies BidCtx} />
            </div>
          </>
        );
      }}
    </Async>
  );
}
