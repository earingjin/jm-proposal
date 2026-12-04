# Phase B (백엔드) 구현 현황

기준: `PRD_v1.1.md` 7장 BE-00 ~ BE-17, 9장 API, 12.1 순서(B-1 → B-2 → B-3). ✅ = 구현·시험 완료, ⬜ = 아직.
서버: `apps/server` (Node.js + 순수 `node:http`, TypeScript, 127.0.0.1 전용). 저장소: `workspace/` 폴더(PLAN 8.2 구조).

## 단계
- ✅ **B0** 서버 기반·검증·오류 형식·로그·계약 시험 틀 (BE-00)
  - 확인: test/base.test.ts (API 계약 시험은 게이트 GB에서)
- ✅ **B1** 작업 폴더 저장소: 입찰 폴더, 예시 입찰, 원자적 저장, 판 이력 (BE-01)
  - 확인: test/base.test.ts: 폴더 구조·예시 입찰 sample·원자적 저장·판 이력 4판·경로 거부
- ✅ **B2** 자료 등록·추출: PDF/DOCX/PPTX, 쪽수 대응, 캐시 (BE-02)
  - 확인: test/sources.test.ts: 2026 RFP 27쪽 실제 추출(한글·인쇄면 대조), 이미지 쪽 미추출, 변형본 누락 쪽 보고, HWP·형식·크기·캐시
- ✅ **B3** 보안: 경로 가둠, AI 입력 필터, 지시문 무력화, 마스킹 (BE-17)
  - 확인: test/jobs.test.ts·base.test.ts: AI 입력 필터(금지·외부불가·G2 제외 카드, 가격 원본, 내부 메모), 성명 마스킹, 지시문 무력화
- ✅ **B4** AI 실행기·작업 큐·어댑터 (BE-03)
  - 확인: test/jobs.test.ts: 작업 id·중복 방지·형식 검증 실패·시간 제한·취소·어댑터 교체
- ✅ **B5** RFP 분석 (BE-04) · 역량 프로파일 (BE-05) · 적합도 (BE-06)
  - 확인: test/domain.test.ts: S01·S02·T02·R05, 카드 상태 규칙, S03 적합도
- ✅ **B6** 전략: 매트릭스·승부 테마·신규사업·예산 검산 (BE-07)
  - 확인: test/domain.test.ts: 매트릭스·S04·T03·S06·테마 3개 제한·R06
- ✅ **B7** 작성: 목차·초안·페이지·판 이력 (BE-08) · 조견표·테마 추적 (BE-09)
  - 확인: test/draft.test.ts (10개 통과)
- ✅ **B8** 규칙 검사 (BE-10) · 모의 평가 (BE-11) · 검토 의견·종료 판정 (BE-12)
  - 확인: test/review.test.ts (10개 통과, 전체 87개 통과)
- ✅ **B9** 결정 기록 (BE-14) · 출력 PPTX/DOCX (BE-15)
  - 확인: test/submit.test.ts (결정·출력 9개)
- ✅ **B10** 리허설 (BE-13) · 결과 학습 (BE-16)
  - 확인: test/submit.test.ts (리허설·결과 학습 5개)
- ✅ **게이트 GB** API 계약 시험(엔드포인트 수 = 시험 수), 타입검사, 전체 시험
  - 확인: test/contract.test.ts 88개(엔드포인트 일치 64 + 응답 모양 23), 타입검사 통과, 서버 전체 189개 통과

## 실행
```
npm install
npm run server          # http://127.0.0.1:8787
npm run test:server
```
