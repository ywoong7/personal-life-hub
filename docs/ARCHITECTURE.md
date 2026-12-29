# 시스템 구조

Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 기반 개인용 앱이다. /는 /people로 이동한다.

- 화면은 src/app 아래에 있고 공통 UI는 src/components에 있다. 사람과 식당 타입은 src/types/entities.ts에 정의한다.
- 개인 노트는 /api/notes에서 개별 저장한다. /api/notes/summary는 사람 관리의 AI 요약에 사용한다.
- src/lib/data/index.ts가 /api/hub에서 전체 Hub를 읽어 메모리에 보관한다. 편집할 때 전체 상태를 PUT으로 전송한다. Hub는 백업 데이터, 식당 분류, revision을 포함한다.
- src/app/api/hub/route.ts가 인증을 검사하고 PUT의 요청 출처도 확인한다. src/lib/data/database.ts가 postgres 라이브러리로 Neon에 접근한다.
- 로그인과 세션은 src/app/api/session/route.ts 및 src/lib/auth.ts를 확인한다. Google 계정 연결은 별도 기능으로 계획한다.
- /api/backup은 일관된 DB 스냅샷을 읽고 복원 시 변경 여부를 확인한 뒤 한 트랜잭션에 저장한다. Google 일정을 새로 조회하거나 발행하지 않는다. 저장된 Google 일정에 만남 정보를 연결하고, 허브에 없는 Google 일정은 보관한 뒤 다음 동기화에서 ID로 확인한다.
- 이전 브라우저 기록은 백업 화면에서 가져온다. 현재 저장 흐름은 [DB 문서](DATABASE.md)를 참고한다.
