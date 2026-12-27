# Lifehub — 개인 라이프 허브

사람과 식당을 한 곳에서 관리하는 개인용 MVP. Next.js App Router, TypeScript, Tailwind CSS로 구성했습니다.

현재 실행과 검증은 [개발 가이드](docs/DEVELOPMENT.md), 기능별 경로는 [기능 지도](docs/FEATURES.md), 다음 작업은 [로드맵](docs/ROADMAP.md)을 참고하세요. 기존 브라우저 저장 설명과 설계 초안은 이전 버전 자료입니다.

## 1. 처음 실행하기 (Windows / macOS)

1. 압축파일을 풉니다. `personal-life-hub` 폴더 안에 `package.json` 파일이 있어야 합니다.
2. [Node.js](https://nodejs.org/) 공식 홈페이지에서 24.x 버전(LTS)을 설치합니다.
3. 폴더에서 터미널을 엽니다. Windows에서는 폴더의 빈 곳을 우클릭해 '터미널에서 열기'를 선택하거나, VS Code에서 **File → Open Folder**로 해당 폴더를 열고 **Terminal → New Terminal**을 선택합니다.
4. 아래 명령을 순서대로 실행합니다.

```bash
npm ci
npm run dev
```

5. 터미널에 표시되는 주소(기본값 **http://127.0.0.1:3000**)를 Chrome 또는 Edge에서 엽니다. 이미 3000번 포트가 사용 중이라면 터미널이 안내하는 포트로 접속합니다.
6. 종료할 때는 터미널에서 Ctrl+C를 누릅니다.

PowerShell이 스크립트 실행을 차단하면 보안 설정을 변경하는 대신 명령 프롬프트(CMD)를 열거나 `npm.cmd ci`, `npm.cmd run dev`를 실행할 수 있습니다.

## 2. 사용법

- **사람 관리**: 이름과 관계 태그 외에 전화번호, 이메일, 회사, 직함, 기타 연락처, 출처/계정 태그를 등록합니다. 전화번호·이메일·태그는 쉼표로 여러 개 입력할 수 있습니다. 출처는 기본, 해외파견, 기타 또는 자유 입력으로 선택하며, 한 사람이 여러 계정에 속할 수 있습니다. 그룹과 계정 필터는 함께 적용됩니다.
- **태그 관리 (2단계 관계 분류)**: 대분류 빠른 버튼 → 소분류 태그를 선택하여 검색·필터합니다. 한 사람에게 여러 소분류 태그를 지정하면 여러 대분류에서 조회됩니다. 초안은 개인 관계(가족·친척·교회·중고등·대학·친구), 업무 관계(지재처·현직장·전직장·직장동료·해외파견·WIPO·유관기관·외부 전문가), 기타 관계(취미·동호회·일반 지인·부동산)입니다. 태그가 없는 사람은 기타 관계의 미분류로 표시합니다. 대분류에 고유 ID를 부여하여 이름 변경 시 사람 기록을 바꾸지 않습니다. 대분류는 추가·이름 변경·삭제할 수 있고 삭제 시 하위 태그를 기타 분류로 이동합니다(기본 기타 분류는 삭제 불가). 소분류 이름은 앱 전체에서 고유하며 변경·이동·삭제가 가능합니다. 기존 태그는 보존하고 알려진 태그를 적절한 대분류에, 알 수 없는 태그를 기타에 둡니다. 관계 태그의 특허청/지식재산처는 지재처로 정규화하지만 역사적 소속 정보나 메모는 바꾸지 않습니다. 계정 출처 태그는 관계와 독립적으로 관리합니다. 실제 연락처 파일은 소스에 포함하지 않습니다.
- **생일**: 사람 등록/수정 화면에서 양력 또는 음력을 선택하고 월·일을 입력합니다. 출생연도를 모르면 비워도 됩니다. 음력은 윤달 여부도 기록할 수 있으며 사람 카드에 구분해 표시됩니다. 이번 버전은 입력한 음력 날짜 자체를 보존하며 해당 연도의 음력 월별 실제 일수/윤달 검증, 양력 자동 환산 또는 알림까지 수행하지 않습니다. 사람 CSV는 생일 구조를 보존하고 예전 CSV도 읽을 수 있습니다. vCard는 연도가 있는 양력 생일을 BDAY로, 음력 또는 연도 미상 생일을 메모로 내보냅니다.
- **날짜별 만남 기록**: 등록/수정 창에서 새 메모와 날짜를 입력한 후 저장하면 이전 기록에 누적됩니다. 지난 기록을 펼쳐 날짜·내용을 수정하거나 삭제할 수 있습니다. 최근 만난 날은 별도 입력입니다. 마이크 버튼은 브라우저의 Web Speech API를 사용하며, 인식된 한국어 텍스트를 같은 메모 입력창에 덧붙입니다. 브라우저/기기 지원, HTTPS 또는 localhost, 마이크 접근 권한 및 음성 서비스 상태에 따라 동작이 달라집니다. 음성 입력을 종료하고 수정한 후 저장하세요. 지원하지 않는 환경에서는 텍스트 입력을 사용하세요.
- **연락처 백업 · 이동**: 사람 목록 상단의 접이식 영역에서 vCard(.vcf) 내보내기, Lifehub 전용 CSV 백업 및 CSV 불러오기를 사용할 수 있습니다. vCard는 전화번호/이메일/회사/직함/메모를 스마트폰 주소록으로 옮기는 용도이며, 계정 태그나 메모의 상세 구조를 복원하려면 CSV를 이용하세요. 여러 Lifehub CSV를 선택해 확인 후 불러올 수 있습니다. 같은 ID 또는 전화번호가 한 사람과 일치하고 주요 값에 충돌이 없으면 태그·메모·연락 정보를 합칩니다. 중복 후보가 여러 명이거나 이름·회사·직함·기타 연락처·생일이 충돌하면 별도 기록으로 보존합니다. Google/삼성 vCard 가져오기 및 실시간 Google 계정 동기화는 아직 구현하지 않았습니다.
- **식당 관리**: 이름, 지역(area)과 선택 입력인 세부 위치(subLocation), 음식 종류(한식·일식·중식·양식·기타), 룸 구비 여부(있음·없음·미확인), 방문 상태, 별점, 평가, 추천 메뉴를 등록합니다. 기존 세부 음식 종류 태그도 보존합니다. 지역·세부 위치·음식 종류·룸·방문 여부·최소 별점 필터가 있으며 식당명 순, 위치순(지역→세부 위치→식당명), 최근등록순(생성 시각 기준), 기존 최근 수정순과 별점 높은순을 선택할 수 있습니다. 카드형식/표형식을 전환할 수 있고 선택한 보기 방식은 동일한 브라우저에 저장됩니다. 모바일 표는 표 영역 안에서 가로로 스크롤할 수 있습니다. 상세 정보에는 주소, 전화번호, 가격, 추천인, 특징, 태그, 지도 링크, 정보 기준일, 영업 확인 및 자료 구분을 저장합니다.
- 각 카드 아래 연필 버튼(수정), 휴지통 버튼(삭제)을 사용합니다. 삭제 시 확인 창이 열립니다.
- 첫 방문 시 가상의 사람 6명과 식당 6곳이 표시됩니다. 기존 브라우저 데이터는 그대로 유지되며, 실제 식당 자료는 소스코드에 포함하지 않습니다.
- **백업 · 복원**: PC 왼쪽 메뉴 또는 모바일 하단 메뉴에서 전체 / 사람 / 식당을 선택해 각각 JSON 파일로 백업할 수 있습니다. 사람 백업에는 미사용 태그와 대분류까지 포함됩니다. 전체 JSON에서 사람 또는 식당만 선택하여 복원할 수도 있습니다. 개별 JSON 복원은 선택한 영역의 저장 키만 변경하고 다른 영역은 그대로 둡니다. 기존 v1 전체 백업도 읽으며 새로운 v2에는 대상(scope)을 표시합니다. 병합은 식당 중복(ID 또는 식당명·지역·세부 위치 동일)을 건너뛰고, 사람은 ID/전화번호 기준으로 충돌 없는 메모·태그를 합칩니다. 기존 값과 태그 분류를 우선하고 새 태그·대분류는 보존합니다. 전체 교체는 선택한 영역이 백업 내용으로 교체되므로 확인 체크 후 실행됩니다. 기존 Lifehub 연락처 CSV·식당 CSV도 대상별로 읽을 수 있습니다. 일반 Google CSV나 별도 Neon 사람 스테이징 CSV를 앱에 직접 복원하는 기능은 이번 단계에 포함하지 않습니다.
- **별도 식당 CSV**: 실제 식당 자료는 프로젝트 외부의 별도 UTF-8 CSV로 전달됩니다. [백업 · 복원] → [백업 파일 선택]에서 CSV 선택 후 기존 식당과 병합하거나 식당만 교체할 수 있습니다. 사람/태그는 변경하지 않습니다. 자료의 최신 영업 상태는 별도로 검증하지 않았습니다.
- 새로고침해도 같은 브라우저에서 저장된 변경 내용이 유지됩니다. 초기 예시 기록은 개별 삭제할 수 있습니다.

### 이전 버전의 저장 데이터 자동 변환

기존과 동일한 브라우저 프로필, 주소와 포트에서 앱을 실행하면 기존 `lifehub:v1:people`, `lifehub:v1:restaurants` 저장소를 그대로 사용합니다. 최초 조회 시 기존 기록을 새 데이터 형태로 바꿉니다. 태그 목록은 새 저장 키 `lifehub:v1:person-tags`에 별도로 보존하며, 기존 사람에게 부여한 태그를 자동 등록합니다. 사람 CSV에는 각 사람에게 연결된 태그가 포함되지만 아직 사용하지 않은 독립 태그 목록은 포함되지 않습니다.

- 기존 자유 형식 연락처가 전화번호 또는 이메일 하나로 명확하면 해당 필드로 이동하고, 나머지는 기타 연락처에 유지합니다.
- 기존 메모는 삭제하지 않고 한 개의 날짜별 기록으로 옮깁니다. 기존 메모 자체의 작성일을 알 수 없으므로 최근 만난 날, 그것도 없으면 기존 사람 기록의 생성일을 사용합니다. 기존 출처를 알 수 없는 사람은 기본 태그를 지정합니다.
- 식당의 '서현관 남쪽', '서현관', '남현관', '북현관 서쪽', '북현관'은 지역 대전청사, 세부 위치는 원래 문구 그대로 사용합니다.
- '법원/시청', '유성', '도룡동'은 지역 대전, 세부 위치는 원래 문구를 사용합니다. '천안 불당' 등 알려진 지역으로 시작하는 값은 지역과 세부 위치로 분리합니다. 알 수 없는 위치는 임의로 분류하지 않고 영역(area)에 원문을 보존합니다.
- 등록/수정 폼에서 지역 빠른 버튼을 선택하거나 직접 입력하고, 목록에서는 동일한 지역/세부 위치 필드만 필터링합니다.
- 자동 변환은 같은 저장 키에서 반복해도 내용이 중복되지 않도록 설계했습니다. 업데이트 전에 중요 데이터는 별도로 보관하는 것을 권장합니다. 통합 JSON 백업은 사람·식당·미사용 태그 목록을 함께 보존합니다.

### 저장 방식 및 개인정보 주의

현재 앱은 로그인 후 Neon PostgreSQL에 저장합니다. 아래 설명은 이전 브라우저 저장 방식에 해당합니다. 주소(출처), 브라우저 프로필, PC가 달라지면 서로 다른 저장소를 쓰므로 자동 동기화되지 않습니다. 시크릿 창 종료, 사이트 데이터 삭제 또는 브라우저 프로필 삭제 시 데이터가 사라질 수 있습니다. 로컬 저장소는 앱 수준의 암호화나 사용자 인증을 제공하지 않습니다.

이 앱은 개인 사용을 전제로 합니다. 실제 식당 자료는 새 소스와 빌드에서 분리했습니다. 다운로드한 백업 파일과 별도 식당 CSV는 개인정보가 포함되므로 GitHub에 업로드하거나 배포 폴더에 복사하지 말고 안전한 곳에 보관하세요. 배포 URL에서는 기존 PC의 localStorage 기록이 자동으로 이전되지 않으므로 통합 JSON 복원을 이용하세요. Neon과 로그인은 아직 구현하지 않았습니다.

## 3. 스마트폰 화면 확인

Chrome/Edge에서 앱을 열고:

1. F12(또는 Ctrl+Shift+I)로 개발자 도구를 엽니다.
2. Ctrl+Shift+M(Apple: Cmd+Shift+M)을 누르거나 개발자 도구 상단의 스마트폰/태블릿 아이콘을 누릅니다.
3. Responsive, iPhone 등 기기를 선택합니다(예: 390 × 844).
4. 카드가 한 열로 보이고, 하단 탭이 고정되는지 확인합니다. 등록 창과 스크롤도 시험할 수 있습니다.
5. 다시 Ctrl+Shift+M을 눌러 PC 화면으로 돌아옵니다.

## 4. 폴더 구조

```text
personal-life-hub/
├── src/
│   ├── app/
│   │   ├── layout.tsx                 # 공통 화면 배치
│   │   ├── page.tsx                   # /people로 이동
│   │   ├── globals.css                # 전역 디자인 스타일
│   │   ├── people/
│   │   │   ├── page.tsx               # /people
│   │   │   ├── people-screen.tsx      # 검색, 필터, 카드
│   │   │   └── person-form.tsx        # 등록/수정 폼
│   │   └── restaurants/
│   │       ├── page.tsx               # /restaurants
│   │       ├── restaurants-screen.tsx
│   │       └── restaurant-form.tsx
│   ├── components/                    # 공통 레이아웃, 모달, 별점 등
│   ├── types/
│   │   └── entities.ts                # 데이터 타입, UUID, 연결 타입
│   └── lib/
│       ├── data/
│       │   ├── repository.ts          # 데이터 접근 인터페이스
│       │   ├── local-storage.ts       # 현재 저장소 구현
│       │   ├── mock.ts                # 예시 데이터
│       │   └── index.ts               # 데이터 저장소 선택 지점
│       ├── use-collection.ts          # 공통 CRUD/로딩 훅
│       ├── navigation.ts              # PC/모바일 메뉴 설정
│       └── dates.ts                   # 날짜 표시/계산
├── tests/                            # Playwright 기능 테스트
├── playwright.config.ts
├── package.json
├── package-lock.json                 # 동일한 의존성 설치용
├── tailwind.config.ts
├── next.config.ts
└── README.md
```

## 5. GitHub 및 Vercel 배포

소스코드와 잠금 파일은 배포 가능한 표준 Next.js 프로젝트로 구성했습니다. 별도 DB 환경 변수 없이 빌드할 수 있습니다. 이번 검증 환경은 Node.js 24.x입니다. Vercel과 로컬의 실행 환경을 일치시키기 위해 package.json의 Node.js 버전을 24.x로 지정했습니다. Next.js 프리셋을 사용하세요. 별도 vercel.json은 필요 없습니다.

```bash
npm run typecheck
npm run build
npm run start
```

- GitHub에서 빈 개인(Private) 저장소를 생성한 뒤, 프로젝트 폴더에서 Git을 이용해 업로드합니다. Git이 설치된 경우 다음과 같이 실행할 수 있습니다.

```bash
git init
git add .
git commit -m "Initial Lifehub MVP"
git branch -M main
git remote add origin <GitHub 저장소 URL>
git push -u origin main
```

- Vercel에서 GitHub 저장소를 Import하고 Next.js 프리셋과 프로젝트 루트(이 폴더)를 사용해 배포합니다. 현재 MVP는 인증 기능이 없으므로 배포된 사이트에 접속하는 사람은 앱 UI와 각자의 가상 예시 데이터를 볼 수 있습니다. 실제 정보 파일을 GitHub나 배포 파일로 업로드하지 마세요. 배포한 앱 안에서 로컬 복원은 가능하지만 브라우저를 공유하는 사람에게는 기록이 노출될 수 있습니다.
- `.gitignore`는 빌드 결과, 환경 변수, 백업/개인 데이터 폴더, CSV·vCard·ZIP·통합 백업 JSON을 제외합니다. `git status --short`와 `git diff --cached --name-only`로 커밋 대상에 실제 데이터가 없는지 확인하세요. 이미 이전 버전을 커밋한 저장소라면 삭제 후에도 커밋 이력에 실제 자료가 남을 수 있으므로 새 저장소로 시작하거나 기존 이력을 정리해 주세요.
- 이 프로젝트에는 실제 GitHub 업로드 또는 Vercel 배포는 포함되지 않았습니다.

## 6. 2단계 — Neon PostgreSQL 및 개인 로그인

현재 `Repository<T>`의 list/create/update/remove 메서드는 모두 비동기입니다. 화면은 저장소 구현을 직접 모르므로, 후속 단계에서 아래처럼 변경할 수 있습니다.

1. 사용자 로그인 및 서버 세션을 구현하고, 로그인된 사용자만 자신의 데이터를 읽고 변경할 수 있도록 서버에서 검증합니다.
2. Neon 연결 문자열은 서버 전용 환경 변수에만 넣습니다. 클라이언트용 `NEXT_PUBLIC_...` 변수로 노출하지 않습니다.
3. 예를 들어 `src/app/api/people/route.ts`, `src/app/api/restaurants/route.ts`와 서버 전용 DB 계층을 추가합니다.
4. 서버 API를 호출하는 `Repository<T>` 어댑터를 만든 뒤 `src/lib/data/index.ts`에서 교체합니다. 서버는 각 요청의 인증 및 입력 검증, 소유자 필터를 수행해야 합니다.
5. 통합 JSON과 별도 식당 CSV를 서버 이전에 재사용합니다. 서버 마이그레이션과 인증은 별도로 구현합니다.

### 식당 CSV 이전 형식 (Neon PostgreSQL)
 
별도 CSV는 101개 식당이며, 기존 ID와 위치 매핑 및 상세자료를 유지합니다. 식당이 아닌 참고정보 1개는 기존 원본 CSV에서 보관하세요. UTF-8 인코딩이고 첫 줄의 헤더는 영문 snake_case입니다. Excel에서 열 때는 UTF-8 CSV 가져오기를 사용하세요. 식당의 현재 수정사항까지 옮기려면 앱의 식당 JSON 백업을 사용하세요. 식당 CSV 내보내기도 제공하지만 생성·수정 시각은 JSON에서만 보존합니다.

DB 연결 전 임시 테이블(staging)에 CSV를 가져오는 것을 추천합니다. 아래는 실제 CSV의 열 순서에 맞춘 하나의 예시이며 최종 앱 DB 스키마 확정 전에는 실제 DB에 실행할 필요가 없습니다. 날짜가 없는 행은 NULL 처리하고, 생성/수정 시각은 최종 테이블에서 DEFAULT now() 등으로 관리할 수 있습니다.

```sql
CREATE TABLE restaurant_import_staging (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  area text,
  sub_location text,
  cuisine_category text,
  cuisines jsonb,
  room_availability text,
  status text,
  rating smallint,
  review text,
  recommended_menu text,
  address text,
  phone text,
  price_info text,
  recommended_by text,
  feature_notes text,
  tags jsonb,
  map_link text,
  information_date date,
  business_verification text,
  source_label text,
  source_row_id text
);
```

배열 열인 cuisines, tags는 JSON 배열이며 jsonb로 가져올 수 있습니다. rating은 원본에 수치가 없어 비어 있습니다. DB 연결 후 인증된 사용자 ID, 시간, 제약 조건을 포함한 최종 테이블로 이동하세요. CSV 파일은 서버 소스나 GitHub에 올리지 않습니다.

### 관계형 데이터 설계 초안

| 테이블 | 설명 |
|---|---|
| users | 로그인 ID |
| people | UUID, user_id, name, tags, contact, phone_numbers, emails, company, job_title, source_tags, birthday, last_met |
| person_notes | UUID, person_id, date, text (텍스트·음성 공통) |
| restaurants | UUID, user_id, name, area, sub_location, cuisine_category, cuisines, room_availability, rating, status, review, recommended_menu, details |
| dining_visits | UUID, user_id, restaurant_id, visited_on, notes |
| dining_visit_people | visit_id, person_id (다대다 연결) |

`Person`, `Restaurant`, `DiningVisit` 타입은 이미 분리되어 있으며, 각 기록에 UUID와 생성·수정 시각을 포함합니다. 연결 기능은 이번 MVP에 표시하거나 저장하지 않고 향후 단계에서 구현할 예정입니다. DB에서는 소유자 일치 조건, 외래키, 삭제 정책, 1~5점 별점 제약 등을 추가해야 합니다.

새 메뉴는 `src/app/schedule/page.tsx`와 같은 App Router 페이지를 만들고 `src/lib/navigation.ts`에 항목을 하나 추가하면 공통 PC/모바일 메뉴에 표시됩니다. 메모와 자산 등도 같은 방식으로 확장할 수 있습니다.

### 사람 CSV 이전 및 캘린더 연계 (설계)
 
별도 사람 Neon 이전용 CSV는 사용자 연락처 원본의 명시적인 관계 라벨만 매핑하며, 추정으로 사람을 분류하지 않습니다. Google 시스템 라벨은 별도 원본 라벨 및 즐겨찾기 정보로 보존합니다. 연락처가 소속된 Google 계정은 파일에서 확인되지 않으면 미지정으로 유지합니다. 원본 이름 구성·전화번호 라벨·사진 등은 스테이징 메타데이터에 보존하고, 전화와 이메일 및 태그는 JSON 배열입니다. 생일/메모가 없으면 null/빈 배열로 유지합니다. 이름이 없는 행은 검토 표시를 붙입니다.
 
Neon으로 가져올 때 id는 uuid; name, company, job_title, department, contact, classification_status는 text; phone_numbers, emails, tags, relation_group_ids, source_tags, birthday, notes, original_labels, source_metadata는 jsonb; last_met은 date; is_favorite, needs_name_review는 boolean; source_row_id는 integer로 임시 스테이징 테이블을 구성할 수 있습니다. 실제 앱 테이블에 이관하기 전에 사용자를 지정하고 원본 이름, 관계 분류, 계정, 중복을 검토합니다. 파일 자체는 GitHub에 올리지 않습니다. 현재 앱 사람 데이터는 기존 Person 타입을 유지하므로 추가 스테이징 필드(부서, 즐겨찾기, 원본 메타데이터)는 추후 DB 설계에서 매핑할 수 있습니다.

일정관리 탭을 추가할 때는 일정 ID, 제목, 시작·종료 날짜/시간, 종일 여부, IANA 시간대, 반복 규칙, 알림, 상태, 관련 personIds/restaurantId, Google connection/calendar/event ID, 동기화 상태 및 갱신 시각을 별도 모델로 설계합니다. 개인 일정과 업무 일정이 다른 계정이면 계정별 권한과 캘린더 선택을 유지합니다. Neon에는 서버 측 OAuth 토큰(보호된 암호화 저장), 사용자 ID, 최소 scope만 관리하며 클라이언트에 비밀값을 노출하지 않습니다. 생일은 기존 Birthday(calendar, year, month, day, leapMonth)에서 하나의 원본 정보로 연동합니다. 양력은 종일 연례 일정, 음력은 해마다 검증된 음양력 변환을 거친 종일 일정으로 생성해야 하며 윤달·2월 29일 정책을 정해야 합니다. 생일 이벤트와 연락처 ID 연결, 사용자별 공개 범위 및 알림 옵션, 중복 생성 방지, 삭제/수정 동기화가 필요합니다. 현재 버전에서는 캘린더 및 생일 일정 자동 생성은 구현하지 않았습니다.

## 7. 선택 사항: 개발 테스트

```bash
npm run typecheck
npm run build
npx playwright install chromium
npm run test:e2e
```

자동 테스트는 별도의 브라우저 컨텍스트에서 예시 데이터 CRUD, 검색/필터, 새로고침 지속성, PC와 모바일 레이아웃, 이전 데이터 변환, 가상 음성 인식 입력, 백업 파일 생성을 확인하도록 작성했습니다. 브라우저 없이 데이터 로직만 실행할 때는 아래 명령을 사용합니다.

```bash
npx playwright test tests/data.spec.ts --workers=1
```

### 주요 변경 파일 (확장 버전)

| 파일 | 역할 |
|---|---|
| `src/types/entities.ts` | 사람·메모·2단계 위치 데이터 타입 |
| `src/app/people/tag-manager.tsx` | 관계·출처 태그 추가, 수정, 삭제, 연결 인원 확인 |
| `src/lib/person-tags.ts`, `src/lib/data/person-tags.ts` | 재사용 가능한 태그 목록, 자동 등록 및 관계 반영 |
| `src/app/people/person-form.tsx` | 연락처 필드, 음성 버튼, 메모 날짜 및 수정 |
| `src/app/people/people-screen.tsx` | 계정 필터와 확장된 사람 카드 |
| `src/app/people/contact-backup.tsx` | 연락처 백업/복원 UI |
| `src/lib/use-dictation.ts` | Web Speech API 연결 (향후 AI STT 교체 지점) |
| `src/lib/contacts.ts` | 전화번호 비교, 중복 후보 검색, 메모 병합 |
| `src/lib/contact-backup.ts` | CSV·vCard 처리 및 충돌 방지 가져오기 |
| `src/lib/birthdays.ts` | 양력/음력 생일 기록, 날짜 검증, CSV/vCard 연동 |
| `src/lib/data/backup.ts`, `src/app/backup/` | 통합 JSON 검증·병합·교체·CSV 식당 불러오기 화면 및 저장 로직 |
| `src/app/restaurants/restaurant-details.tsx` | 상세 자료 표시 |
| `src/app/restaurants/restaurant-form.tsx` | 두 위치 입력 필드 및 빠른 지역 버튼 |
| `src/app/restaurants/restaurants-screen.tsx` | 위치 표시, 지역·세부 위치 필터 |
| `src/lib/restaurants.ts` | 기존 위치 매핑 규칙 및 빠른 지역 상수 |
| `src/lib/data/migrations.ts` | 이전 데이터 호환 변환 |
| `src/lib/data/local-storage.ts`, `index.ts`, `mock.ts` | 저장소 연결, 변환 실행, 예시 데이터 |
| `tests/data.spec.ts`, `tests/lifehub.spec.ts` | 데이터 및 화면 테스트 |
