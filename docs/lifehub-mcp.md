# Lifehub MCP 연결

Lifehub MCP는 Streamable HTTP로 23개 도구를 제공한다. ChatGPT용 REST 키는 Lifehub 서버 내부에서만 사용한다. 외부 클라이언트는 OAuth 2.1과 PKCE로 받은 토큰을 사용한다. 기존 REST 키를 MCP 토큰으로 사용할 수 없다.

## 개발 환경

1. 개발 DB인지 확인하고 `db/018-assistant.sql`, `db/019-external-proposals.sql`, `db/020-mcp-grants.sql`, `db/021-greeting-results.sql`을 순서대로 적용한다. 020까지 적용했다면 021만 실행한다.
2. 개발용 `.env.local`에 기존 `DATABASE_URL`, `APP_PASSWORD`, `EXTERNAL_API_KEY_CHATGPT`와 `LIFEHUB_MCP_ORIGIN=http://127.0.0.1:3000`을 설정한다. 상세 조회가 필요할 때만 `EXTERNAL_API_DETAIL_CLIENTS`에 `chatgpt`를 포함한다.
3. `npm.cmd run dev`로 실행한다. MCP 주소는 `http://127.0.0.1:3000/mcp`다. `localhost`와 `127.0.0.1`은 서로 다른 주소이므로 하나로 통일한다.
4. 개발 서버를 실행한 상태에서 `node tests/mcp-smoke.mjs <확인한 개발 DB 호스트명>`을 실행한다. 브라우저를 별도로 지정하려면 `CHROMIUM_PATH`에 Chrome 실행 파일 경로를 설정한다. 테스트는 로그인, 동의, 코드 교환, 인사·노트·식당 조회, 시험 할 일·식당·일정 제안과 취소, 토큰 갱신·폐기, 읽기 전용 권한을 검증한다. 콜백은 로컬에서 확인하며 ChatGPT에 코드를 보내지 않는다.

## 연결 방식

서버는 `/.well-known/oauth-protected-resource/mcp`와 `/.well-known/oauth-authorization-server`에서 설정을 제공한다. 등록 방식은 ChatGPT의 고정 Client ID Metadata Document(CIMD)다. `https://chatgpt.com/oauth/client.json`과 `https://chatgpt.com/connector_platform_oauth_redirect`만 허용하며, 서버가 해당 문서에 등록된 리디렉션 및 공개 클라이언트 지원을 확인한다. 로그인 후 사용자가 연결을 허용하면 일회용 코드가 발급된다. 토큰 교환에는 S256 PKCE와 정확한 리소스 주소가 필요하다.

- `lifehub.read`는 사람·식당·일정·경조사·인사·노트 목록과 기본 단건 조회를 허용한다.
- `lifehub.detail`은 요청한 단건 상세 필드를 추가로 허용한다. REST 키에도 상세 권한이 있어야 한다.
- `lifehub.propose`는 등록·수정 제안 및 상태 조회를 허용한다. 삭제나 승인 실행 도구는 없다.
- 연결 요청에서 범위를 생략하면 기본 조회만 허용한다. 모든 작업을 쓰려면 세 범위를 함께 요청한다.
- 코드는 5분간 한 번만 쓸 수 있다. 접근 토큰은 1시간, 갱신 토큰은 30일간 유효하다. 갱신할 때 두 토큰을 모두 교체한다. 토큰과 코드는 해시로만 저장한다. 비밀번호 변경 시 이전 연결은 무효화된다. `POST /mcp/revoke`에 `client_id`와 `token`을 폼 형식으로 보내 연결을 폐기할 수 있다.

## 추가 도구

| 도구 | 사용 방법 |
| --- | --- |
| `listGreetings` | `year`와 `season`으로 올해 대상과 답장 필요 여부를 확인한다. 기본 20건, 최대 50건이다. |
| `proposeGreetings` | `personIds` 1~50개, `year`, `season`, `date`, `direction`을 지정한다. `given`은 보냄과 답장 완료, `received`는 받음이다. 한 링크에서 선택한 사람만 반영한다. |
| `listNotes`, `getNote` | `kind=todo`로 할 일을 찾는다. 단건 본문은 상세 권한으로 `fields=body`를 지정한다. |
| `proposeNote`, `proposeNoteUpdate` | `kind`와 `body`로 등록한다. 수정 시 `id`와 최신 `version`을 지정한다. `done=true`로 완료를 제안한다. |
| `proposePersonUpdate`, `proposePersonNote` | `id`로 소속·직함을 수정하거나 전화번호·태그를 추가한다. 사람 메모는 `date`와 `text`로 추가한다. |
식당 등록은 `proposeRestaurant`로 제안한다. 전화번호(`phone`), 주소(`address`), 지도 링크(`mapUrl`), 후기(`review`)를 선택해 함께 보낼 수 있다. 상세 권한이 있을 때 `getRestaurant`의 `fields`에 필요한 항목만 쉼표로 구분해 지정한다. 예를 들어 주소와 지도 링크만 필요하면 `address,mapUrl`을 보낸다.

식당 수정은 `proposeRestaurantUpdate`로 제안한다. `name`은 식당 이름, `category`는 음식 대분류다. 세부 음식 태그는 `addCuisines`로 추가한다. 사용자가 전체 교체나 삭제를 명시했을 때만 `replaceCuisines`로 남길 태그를 지정한다. 빈 배열은 세부 태그를 모두 지운다.

기록의 필드와 중복 처리, 승인 규칙은 [Lifehub 외부 AI 사용 설명서](lifehub-manual-for-ai.md)를 따른다.

쓰기 제안마다 `requestId`가 필요하다. 사용자에게 `approvalUrl`을 표시하고 10분 안에 웹에서 승인하도록 안내한다. `getProposal`의 `id`에는 `proposalId`를 넣는다. 인사 묶음은 `done`이어도 `results`에서 반영·기존 기록·충돌·미선택을 구분한다.

## 향후 웹과 모바일에서 사용하기

로컬 개발 서버는 ChatGPT 웹이나 휴대폰에서 접근할 수 없다. 실제 연결에는 승인된 HTTPS 환경이 필요하다. 개발 브랜치에 공개 테스트를 계획한다면 운영 데이터 복사본을 공개하지 않고 별도 시험용 자료와 키를 사용한다.

1. 배포할 환경의 DB에 021까지 적용하고 서버 환경변수 `LIFEHUB_MCP_ORIGIN`을 해당 환경의 HTTPS 원본 주소로 설정한다. 경로나 마지막 슬래시를 붙이지 않는다. 값을 설정하지 않으면 MCP는 비활성화된다. 개발 비밀번호와 키는 재사용하지 않는다.
2. ChatGPT 웹에서 **Plugins → + → Add custom MCP server**로 이동한다. 해당 메뉴는 계정과 워크스페이스 권한에 따라 달라진다. 서버 URL은 설정한 HTTPS 주소 뒤에 `/mcp`를 붙인 값이다.
3. OAuth와 CIMD를 사용한다. ChatGPT가 표시하는 클라이언트 주소와 콜백이 위 고정 주소와 일치하는지 확인한다. 서버에는 외부 AI용 REST 키를 붙여넣지 않는다.
4. Lifehub에 로그인하고 연결 허용을 선택한다. 설치한 플러그인을 새 대화에서 @로 선택하고 식당 조회부터 확인한다. 제안의 링크를 열면 별도의 웹 승인 화면이 표시된다.
5. 같은 계정의 모바일 앱에서 플러그인 사용 가능 여부와 도구 호출을 확인한다. 모바일 접근은 계정의 플러그인 지원에 따라 달라진다.

[ChatGPT MCP 연결 안내](https://developers.openai.com/api/docs/guides/custom-mcp-server) · [OAuth 인증 안내](https://developers.openai.com/plugins/build/auth)

## 식당 상세 조회와 등록 제안 운영 검증 (2027-01-01)

배포 커밋 `fcb8474` 기준으로 ChatGPT의 Lifehub Primary 연결이 운영 `/mcp`를 가리키는지 확인했다. 도구를 새로고침한 뒤 새 대화에서 `@Lifehub`를 선택해 상세 조회와 등록 제안의 입력 정의에 전화번호, 주소, 지도 링크, 후기가 모두 포함된 것을 확인했다.

- **상세 조회** — 운영 식당 한 곳에 `getRestaurant`의 `fields`로 `phone,address,mapUrl,review`를 지정했다. 네 항목 모두 값이 채워져 있었다. 지도 링크는 URL 형식만 확인했다.
- **등록 제안** — 중복 검색 결과가 0건인 테스트 식당의 등록을 한 건 제안했다. 웹 승인 화면에서 네 항목이 입력값과 일치했다.
- **취소** — 승인 실행 전에 제안을 취소했다. 페이지를 새로고침해도 취소 상태가 유지됐다. `getProposal`은 `status: cancelled`와 `recordId: null`을 반환했다. 지역 제한 없이 테스트 식당 이름을 검색한 결과는 0건이었다.

이번 운영 검증은 취소와 미등록 확인까지로 마쳤다. **실제 저장과 재조회는 다음 식당 등록 때 확인한다.** 사용자가 웹에서 등록을 실행한 뒤 `getProposal`에서 `done` 상태와 `recordId`를 확인하고, 해당 ID로 `getRestaurant`을 호출해 입력한 상세 항목이 저장된 값과 일치하는지 대조한다.
