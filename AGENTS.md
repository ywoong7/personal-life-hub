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
