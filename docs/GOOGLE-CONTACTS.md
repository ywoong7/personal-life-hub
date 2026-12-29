# Google 연락처 연결

1. [Google Cloud](https://console.cloud.google.com/)에서 Life Hub 프로젝트를 선택하거나 만든다. [People API](https://console.cloud.google.com/apis/library/people.googleapis.com)를 활성화한다.
2. [Google Auth Platform](https://console.cloud.google.com/auth/overview)에서 앱 이름과 지원 이메일을 설정한다. 개인 Gmail은 외부 사용자로 설정하고 테스트 사용자에 주계정 하나만 추가한다. 테스트 상태에서는 갱신 토큰이 7일 후 만료될 수 있다.
3. 데이터 액세스에 openid, email, https://www.googleapis.com/auth/contacts.readonly 를 설정한다. 클라이언트에서 웹 애플리케이션을 만든다. 승인된 리디렉션 URI는 실제 앱의 HTTPS 주소 뒤에 /api/google-contacts 를 붙인다. 로컬은 http://127.0.0.1:3000/api/google-contacts 를 사용한다.
4. .env.local 또는 Vercel 서버 환경 변수에 아래 다섯 값을 등록한다. GOOGLE_CONTACTS_KEY는 PowerShell에서 `node -p "require('node:crypto').randomBytes(32).toString('base64')"`로 한 번 생성해 안전하게 보관한다. 키를 바꾸기 전에 연결을 해제한다.

| 변수 | 값 |
| --- | --- |
| GOOGLE_CLIENT_ID | 웹 클라이언트 ID |
| GOOGLE_CLIENT_SECRET | 웹 클라이언트 비밀값 |
| GOOGLE_CONTACTS_EMAIL | 주계정 이메일 |
| GOOGLE_CONTACTS_KEY | 32바이트 키의 Base64 값 |
| GOOGLE_CONTACTS_REDIRECT_URI | 등록한 리디렉션 URI 전체 |

5. 대상 Neon DB에 db/003-google-contacts.sql을 적용한다. 기존 테이블과 별도로 암호화된 토큰 한 건을 저장한다. 서버를 재시작하거나 재배포한다.
6. 사람 관리 → Google 연락처 → Google 계정 연결에서 주계정을 승인한다. 이름·전화번호·이메일과 다음 페이지를 확인한다. 연결 해제는 Google 권한을 철회하고 저장된 토큰을 삭제한다.

[Google OAuth 안내](https://developers.google.com/identity/protocols/oauth2/web-server) · [People API](https://developers.google.com/people/api/rest/v1/people.connections/list)

## 계정 추가

db/008-google-accounts.sql 적용 후 사람 관리 → Google 연락처에서 기본, 부동산, 제네바, 두바이 중 출처를 선택한다. 기본은 GOOGLE_CONTACTS_EMAIL 계정이다. 추가 계정은 Google 로그인에서 선택하고 연락처 읽기 및 쓰기를 승인한다. 테스트 모드이면 Google Auth Platform의 테스트 사용자에 각 계정을 등록한다.

추가 계정은 일시중지 상태로 시작한다. 계정과 미리보기를 확인한 뒤 동기화를 재개한다. 앱을 열 때와 5분마다 활성 계정별로 확인하고, 인물 수정 직후 해당 계정만 확인한다. 한 사람의 자동 전송 대상은 한 계정으로 제한한다. 연결을 해제해도 허브 인물은 유지된다. 관계 태그와 Google 라벨 연동은 별도 작업이다.
