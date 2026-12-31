# 개발과 검증

Node.js 24에서 프로젝트 루트의 PowerShell을 사용한다. 최초 설치는 `npm.cmd ci`로 진행한다. .env.local에 개발용 DATABASE_URL과 APP_PASSWORD를 설정한다. [환경 설정과 Vercel 배포](../NEON.md)를 참고한다.

| 작업 | 명령 |
| --- | --- |
| 개발 서버 | npm.cmd run dev |
| 타입 검사 | npm.cmd run typecheck |
| 빌드 | npm.cmd run build |
| 빌드 실행 | npm.cmd run start |
| MCP 연결 테스트 | node tests/mcp-smoke.mjs <개발 DB 호스트명> (docs/lifehub-mcp.md 참조) |
| 데이터 테스트 | npm.cmd run test:e2e -- tests/data.spec.ts |
| 화면 테스트 | npm.cmd run test:e2e -- tests/lifehub.spec.ts |

기본 주소는 http://127.0.0.1:3000 이다. 화면 변경은 로그인 후 모바일과 PC에서 확인한다. 저장 변경은 새로고침 후 값과 백업 복원 결과를 확인한다.

Playwright는 기존 3000번 서버를 재사용할 수 있다. 실행 전 서버와 DB가 테스트 전용인지 확인한다. 화면 테스트는 예시 인물 6명과 등록·수정·삭제를 전제로 하므로 현재 로그인 흐름과 테스트 자료를 먼저 점검한다.
