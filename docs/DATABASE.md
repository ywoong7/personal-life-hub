# 저장 구조와 변경 시 주의점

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
