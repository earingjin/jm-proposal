# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 프로젝트

JM 입찰 제안서 작성 지원 도구. 명세는 상위 폴더 `../PRD_v1.1.md`(요구사항·API 9장)와 `../PLAN_v1.1.md`. Phase F(프론트엔드)와 Phase B(백엔드, 아래 「백엔드」 절)가 모두 구현되어 있다. 진행 상황은 `PROGRESS_FE.md`의 단계별 ✅/⬜ 체크리스트로 관리하고, 단계를 끝낼 때마다 갱신한다. 사용자는 한국어를 쓴다.

## 명령어 (루트에서, npm workspaces)

- `npm run dev` — Vite 개발 서버 (http://127.0.0.1:5173)
- `npm run build` — `tsc --noEmit` 후 vite build
- `npm run typecheck` — web + shared 타입 검사
- `npm test` — shared의 vitest (규칙 함수 32개). 단일 파일/테스트: `npx vitest run -w @jm/shared -t "이름"` 또는 `cd packages/shared && npx vitest run src/rules.test.ts`
- e2e: 개발 서버를 띄운 상태에서 `node e2e/stage7.mjs` (playwright-core 스크립트, `e2e/lib.mjs`의 `launch/check/summary` 사용). 단계별 `smoke/stage5/stage6/stage7.mjs`. `e2e/dbg.mjs`는 임시 디버그용.

## 구조

- `packages/shared` — 데이터 모델(`types.ts`)과 **순수 규칙 함수**(`rules.ts`: 예산·쪽수·금지표현·마스킹·요구 커버리지·크로스워크·종료기준·결정 경로 등). 화면과 목 서버가 같은 규칙을 공유한다.
- `fixtures/tourism-2026` (`@jm/fixtures`) — 2026 관광일자리 RFP 예시 데이터(요구 37, 평가항목 7, 카드 30, 페이지 38 등). 일부러 결함을 심어 둔 페이지/카드가 있다(검증 시나리오용).
- `apps/web` — React + react-router + TanStack Query.
  - **목 API**: `src/mock/index.ts`가 `window.fetch`를 가로채 `/api/*`를 처리한다(PRD 9장과 같은 URL/응답 형태). 상태는 localStorage `jm-mock-db-v1`. `VITE_API_MODE=mock|real`(`apps/web/.env`, `src/config.ts`)로 전환.
  - **fixtures는 `src/mock/*`에서만 import** 한다. 화면은 항상 `src/api`(`useGet/useMutate/useJobs`)로만 데이터를 읽는다.
  - **Job 패턴**: `POST /bids/:id/jobs` → `GET /bids/:id/jobs` 폴링. 목은 `mock/jobs.ts`의 `tickJobs`(500ms setInterval, 시간 기반 상태)가 처리. 실패 시나리오는 설정 모달의 DevPanel에서 토글.
  - 모든 mutation은 `qc.invalidateQueries()`(useMutate). 파생 값(적합도, 종료기준 등)은 `mock/compute.ts`에서 **조회 시점에 계산**되므로 카드 상태가 바뀌면 다시 판정하지 않아도 반영된다.
  - 라우트는 `src/routes.ts`(SCREENS/STAGES)와 `src/pages/screens.tsx`(레지스트리)에 등록해야 화면이 노출된다. 입찰 하위 화면은 `BidLayout`의 `useBid()` 컨텍스트(`bidId, ov, locked`)를 쓴다.

## 규칙·관례

- 색은 `styles/tokens.css`의 토큰만 사용(다른 곳에 hex 금지). 상태는 색 + 텍스트 칩으로 표시.
- 모든 비동기 화면은 `<Async>`로 4상태(빈/로딩/오류/정상)를 처리하고, 데이터 출처는 `<SourceBadge>`(내장 예시/실제 AI 분석/사람 입력)로 표기.
- AI는 카드 상태·결정을 바꾸지 못하고 사람만 바꾼다. 결정(G1~G5)은 결정자·이유 필수이며 "사내 공식 결재를 대신하지 않습니다" 문구를 유지.
- 결정 연동: 테마 변경 → G3 재검토, 예산/운영 변경 → G4 재검토, G5 이후 쪽수 변경 → G5 재검토. G4 승인은 비용 확인 필수, G5 제출 승인은 G1 승인이 선행되어야 한다.
- 쪽수 인쇄 번호는 RFP PDF 기준 `2·pdf쪽−1`(왼쪽)/`2·pdf쪽`(오른쪽). 본문 한도 40쪽.
- 개발 서버가 도는 상태에서 e2e를 돌리면 목 DB(localStorage)는 브라우저 컨텍스트마다 새로 시작된다.

## 백엔드 (Phase B, apps/server)

- 진행 상황은 `PROGRESS_BE.md`. 실행: `npm run server`(127.0.0.1:8787), 시험: `npm run test:server`. 프런트는 `VITE_API_MODE=real`로 연결.
- 순수 `node:http` + TypeScript(tsx). 작업 폴더는 `workspace/`(gitignore). AI 어댑터는 `JM_AI_ADAPTER=fixture|claude-code`(기본: `claude`가 PATH에 있으면 claude-code).
- 목업 `mock/handlers.ts`의 응답 모양이 기준이며 `apps/server/test/contract.test.ts`가 일치를 검사한다. 서버에만 있는 추가 엔드포인트: `/profile/similar`, `/bids/:id/needs`, `/lever`, `/page-count`, `/rehearsal/restore`, `/result/compare`.

## e2e 실행

`npm run e2e -- <smoke|stage5|stage6|stage7> [--real]` — 임시 폴더·임시 포트로 서버(와 화면)를 따로 띄워 실행하고 끝나면 지운다. 평소 쓰는 `workspace/`와 개발 서버(5173·8787)는 건드리지 않는다. 기본은 목업 API, `--real`은 임시 폴더를 쓰는 실제 백엔드(내장 예시 어댑터). `smoke`의 「목업 배지」 항목처럼 목업 전제인 검사는 `--real`에서 실패할 수 있다.
