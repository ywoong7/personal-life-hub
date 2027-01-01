<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Life Hub 개발 지침

- Lifehub 작업은 E:\dev\lifehub-main에서만 진행한다. 시작 전에 작업 경로와 Git 저장소 루트를 확인하고, 다른 경로에서 시작한 경우 모든 명령의 작업 폴더를 E:\dev\lifehub-main으로 명시한다. OneDrive의 사본을 사용하거나 그곳에 파일을 저장하지 않는다. 삭제된 ChatGPT 및 ChatGPT(OLD) 폴더를 다시 만들지 않는다.
- 요청 범위와 git status를 확인하고 기존 작업을 보존한다. 기능별 진입점은 [기능 지도](docs/FEATURES.md)에서 찾고 관련 파일과 테스트만 읽는다. 문서와 코드가 다르면 실제 동작을 확인해 문서를 고친다.
- 화면과 API는 [구조](docs/ARCHITECTURE.md), 저장과 백업은 [DB](docs/DATABASE.md), 실행과 검증은 [개발](docs/DEVELOPMENT.md)을 참조한다. 기존 함수와 컴포넌트를 재사용하고 한국어 문구와 모바일·PC 동작을 확인한다.
- 개인정보, 환경 변수 값, 백업 원문을 출력하거나 커밋하지 않는다. 운영 DB 변경 전 영향과 복구 절차를 확인하고 격리된 DB에서 기존 자료 호환성을 검증한다.
- 사람관리 변경 시 복수 연락처, 관계 태그, 출처, 생일, 메모 보존을 확인한다. Google 연동은 주계정 하나부터 시작하며 개인 기록은 허브에만 둔다.
- 변경에 맞는 검증을 실행하고 결과와 미검증 항목을 간결히 보고한다. 주요 변경은 [변경 이력](docs/CHANGELOG.md)에 기록하고 단계가 바뀌면 [로드맵](docs/ROADMAP.md)을 갱신한다.
- 모델 선택이 가능하면 일반 개발은 Sol Medium, 단순 수정은 Terra 또는 Luna Low, 인증·동기화·마이그레이션은 Astra High를 권장한다.

## 작업 범위와 배포

- PC 부팅 시 로컬 서버 자동 실행을 등록하지 않는다. 개발 서버는 필요할 때만 `npm.cmd run dev`로 실행한다.
- 검토만 요청받으면 파일을 수정하지 않는다. 영향이 큰 변경은 구현 전에 영향 범위와 예외 상황을 점검한다. 검토, 구현, 커밋, 운영 배포는 각각 요청받은 범위에서 진행한다.
- 기능별로 구현과 검증을 마친 뒤 요청된 변경만 묶어 커밋한다. 운영 배포는 사용자가 지정한 시점에 진행하고 배포 전 타입 검사와 빌드, 배포 후 운영 상태를 확인한다.

## 화면과 반응형 설계

- 새 화면과 기능은 예시 데이터로 모바일과 PC에서 함께 확인한다. 기존 타입, 데이터 처리, 화면 구조를 따르고 실제 개인정보를 테스트 자료로 사용하지 않는다.
- 라이트·다크·시스템 모드를 처음부터 고려한다. 공통 색상은 CSS 변수와 Tailwind 색상 클래스를 재사용하고, 화면별 강조색은 `dark:` 변형과 함께 검토한다. 저장한 모드로 새로고침할 때 첫 화면이 깜빡이지 않는지, 시스템 설정 변경이 즉시 반영되는지 확인한다.
- 고정 스티커, 모달, 달력, 상태 배지의 글자·아이콘·배경 대비를 두 모드에서 확인한다. 긴 목록은 기본 접힘과 한 줄 요약을 우선 검토하고 전체 내용을 다시 볼 수 있게 한다. PC는 내부 스크롤, 모바일은 더 보기를 사용하며 표시 건수와 높이는 화면에 맞춘다.

## 환경 분리와 DB 변경

- 로컬 `.env.local`은 개발 DB만 사용한다. Vercel Preview는 운영과 분리된 DB 브랜치와 별도 비밀번호를 사용한다. 운영 DB 연결 정보와 운영 키는 Vercel Production에만 설정한다. 테스트 데이터를 운영 DB에 반입하거나 기존 데이터를 덮어쓰지 않는다.
- 스키마 변경은 `db/NNN-설명.sql`에 다음 번호로 기록한다. 적용 전 대상 DB와 기존 적용 이력을 확인하고, 격리된 개발 DB에서 기존 자료 보존과 재실행 안전성을 검증한다.
- 운영 배포 전에 새 SQL의 적용 필요 여부와 순서를 확인한다. 운영 DB 변경은 별도로 승인된 범위에서만 진행하며, 실행 전 백업과 복구 절차를 확인하고 실행 후 적용 결과를 검증한다.

## 외부 AI 연동

- 서비스별 인증과 권한을 분리하고 비밀값을 문서나 채팅에 기록하지 않는다. 목록 조회에서는 민감 정보를 숨기고 단건 상세 조회는 허용된 필드만 제공한다.
- [Lifehub MCP 권한](docs/lifehub-mcp.md)을 따른다. 등록·수정은 제안으로 남기고 웹에서 사용자가 확인한 뒤 실행한다. MCP에 삭제나 승인 실행 도구를 노출하지 않는다.
