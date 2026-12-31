# 기능별 코드 위치

| 기능 | 먼저 볼 파일 |
| --- | --- |
| ChatGPT MCP | src/app/mcp, src/lib/mcp, src/app/.well-known, docs/lifehub-mcp.md |
| 외부 AI API | src/app/api/ext, src/app/approve, src/app/api/assistant/external, docs/openapi-lifehub.yaml |
| AI 비서 | src/components/assistant.tsx, src/app/api/assistant, src/app/api/schedule/service.ts |
| 실시간 음성 조회 | src/components/live-assistant.ts, src/app/api/assistant/live/route.ts, public/assistant-mic.js |
| 노트/할 일 | src/app/notes, src/app/api/notes/route.ts, src/lib/notes.ts |
| 일정과 만남 | src/app/schedule, src/app/api/schedule, src/lib/schedule.ts |
| 사람 목록·검색·필터 | src/app/people/people-screen.tsx |
| 경조사 장부·새해 및 명절 인사 | src/app/people/person-events.tsx, src/app/api/person-events/route.ts |
| 사람 입력·수정 | src/app/people/person-form.tsx, src/types/entities.ts |
| 전화번호·생일·중복 | src/lib/contacts.ts, src/lib/birthdays.ts, src/lib/contact-backup.ts |
| 관계·출처 태그 | src/app/people/tag-manager.tsx, src/lib/person-tags.ts |
| 연락처 백업 | src/app/people/contact-backup.tsx |
| 식당 목록·상세·편집 | src/app/restaurants/의 restaurants-screen.tsx, restaurant-details.tsx, restaurant-form.tsx |
| 식당 분류 | src/app/restaurants/food-manager.tsx |
| 백업·복원 | src/app/backup, src/app/api/backup/route.ts, src/lib/data/archive.ts, src/lib/data/backup.ts |
| 로그인·설정 | src/app/login/page.tsx, src/app/settings/page.tsx, src/lib/auth.ts |
| 공통 저장 | src/lib/data/index.ts → src/app/api/hub/route.ts → src/lib/data/database.ts |

화면 수정은 해당 화면부터 읽고, 저장 형식이 바뀔 때만 [DB 문서](DATABASE.md)와 백업 코드를 함께 확인한다.
