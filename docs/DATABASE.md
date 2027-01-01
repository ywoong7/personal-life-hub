# 저장 구조와 변경 시 주의점

## ChatGPT MCP 연결

MCP를 활성화하기 전에 db/020-mcp-grants.sql을 적용한다. mcp_grants는 승인 코드와 접근·갱신 토큰의 해시, 권한 범위, 리소스 주소, 비밀번호 버전, 만료 시각을 보관한다. 새 동의 시 만료된 항목을 정리한다. 앱 JSON 백업에 포함하지 않는다. 연결을 비활성화하려면 LIFEHUB_MCP_ORIGIN을 제거하고 서버를 다시 시작한다.

## 외부 AI 승인

인사 묶음 승인 배포 전에 019와 020까지 적용된 DB에 db/021-greeting-results.sql을 실행한다. 기존 제안은 NULL로 유지되며 승인 결과는 제안과 함께 정리된다. 롤백 시 이전 앱을 먼저 배포하고 결과 열을 유지한다.

외부 API를 켜기 전에 db/019-external-proposals.sql을 적용한다. 기존 승인 테이블에 요청 ID, 요청 내용 해시, 저장된 기록 ID를 추가한다. 요청 ID는 외부 키별로 고유하며, 웹에서 승인하면 저장과 상태 변경이 같은 DB 트랜잭션에서 처리된다. 키 원문은 저장하지 않는다. 018만 적용한 앱도 기존 승인 처리를 계속 사용할 수 있다.

## AI 비서

기존 DB에 db/018-assistant.sql을 적용한 뒤 AI 비서를 배포한다. assistant_proposals는 확인 카드의 변경 내용과 세션 해시, 만료 시각, 실행 상태를 보관한다. 유효 기간은 10분이다. 실행 완료·취소·충돌 시 변경 내용을 비우고, 새 제안 생성 시 만료 후 하루가 지난 행을 삭제한다. 이 테이블은 앱 JSON 백업에서 제외한다. 이전 버전으로 돌아갈 때는 앱을 먼저 되돌리고 대기 중인 제안이 없는지 확인한 뒤 필요하면 이 테이블만 제거한다.

## 식당 특징

db/017-restaurant-features.sql은 hub_state.restaurant_features에 빠른 선택 목록과 숨김 상태를 저장한다. 식당별 태그는 details.tags에 유지하며 전체 및 식당 JSON 백업에 목록을 포함한다.

## 일정과 식당

db/016-schedule-restaurant.sql을 적용하면 schedules.restaurant_id에 선택한 식당 ID를 저장한다. 식당 삭제 시 연결만 해제한다. 일정 백업에는 restaurantId를 포함한다. 방문 일정 수는 종료된 미취소·미삭제 일정 기준으로 계산한다.

## 경조사와 인사

db/015-person-events.sql을 적용한 뒤 /api/person-events에서 조회하고 저장한다. person_occasions는 행사, person_events는 개인별 기록, greeting_targets는 행사별 명단이다. 신정·설날·추석 명단은 연도별로 독립적으로 관리한다. 연락처의 신정 대상 체크와 새해인사 탭의 신정 명단은 같은 greeting_targets 행을 사용한다. 설날과 추석의 올해 신정 명단 필터는 해당 연도 신정 대상을 표시한다. 지난해 명단 필터는 직전 연도 같은 행사 대상을 표시하며 개별 선택할 수 있다. 지난해 명단 추가는 같은 행사에서 빠진 대상만 추가한다.

과거 자료는 행사 ID와 원본 이름을 보존하고, 원본 파일·시트·행을 식별하는 source_row로 중복 등록을 막는다. 날짜가 불명확하면 event_date를 비운다. 기존 앱 JSON 백업에는 경조사와 인사 기록이 포함되지 않으므로 Neon 스냅샷을 사용한다.

db/001-hub.sql은 빈 DB 초기화용이며 db/002-settings.sql은 태그 순서와 비밀번호 설정을 추가한다. 실제 읽기와 쓰기는 src/lib/data/database.ts에서 확인한다.

| 테이블 | 내용 |
| --- | --- |
| notes | 개인 메모·링크·할 일은 db/012-notes.sql로 관리한다. db/013-stickers.sql은 제목과 사진을 추가한다. db/014-note-images.sql은 사진별 ID와 순서를 추가하고 기존 사진을 첫 번째로 유지한다. 노트당 최대 5장이다. 이전 API의 사진 저장과 호환되지 않으므로 새 API와 함께 적용한다. 제목은 백업에 포함하며 사진은 DB에만 보관한다. 전체 백업 또는 노트 단독 백업에 포함하며 version으로 동시 수정을 확인한다. |
| schedules, calendar_connection | 일정·만남 메모, 암호화된 캘린더 연결 정보. db/011-schedule.sql을 사용하며 일정 데이터만 백업한다. |
| people | id, 이름, 정규화된 phone_keys, profile, birthday, last_met, notes, 생성·수정 시각 |
| relation_groups, tags | 관계 대분류와 태그 목록. tags는 관계, sourceTags는 출처, areas·categories·cuisines는 식당 분류 |
| person_tags, restaurant_tags | 각 레코드와 태그 연결 |
| restaurants | 위치, 평가, 방문 상태, 추천 메뉴, details 등 |
| dining_visits, visit_people | 방문과 동행자용 스키마. 사용 범위는 저장 코드에서 확인 |
| hub_state, hub_password | 전체 revision과 비밀번호 설정 |

v3 JSON은 hub(기존 v2 사람·식당 및 분류), notes, schedules 중 선택한 부분만 담는다. v1·v2 JSON 및 기존 CSV는 해당 자료만 복원한다. 비밀번호와 연결 토큰은 제외한다. 복원 직전 파일은 브라우저로 내려받는다. 노트·일정은 추가 및 명시적으로 선택한 충돌만 갱신하므로 복원 후 추가된 기록은 별도로 정리한다.

profile은 phoneNumbers, phoneLabels, emails, contact, company, jobTitle을 저장한다. writeHub가 JSON을 다시 구성하므로 필드 추가 시 읽기·쓰기·백업·복원을 함께 점검한다.

**전체 저장 시 누락된 사람과 식당은 삭제된다.** writeHub는 트랜잭션에서 revision 일치 시에만 증가시키고 저장한다. 충돌 시 API는 409를 반환한다. 최신 데이터를 다시 읽고 변경을 재적용한다. 직접 SQL 수정도 같은 트랜잭션에서 revision을 올린다.

운영 변경 전 백업과 복구 절차를 확인하고 격리된 DB에서 먼저 검증한다. 배포 및 기존 데이터 이전은 [NEON.md](../NEON.md)를 참고한다.
