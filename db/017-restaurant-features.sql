alter table hub_state add column if not exists restaurant_features jsonb not null
  default '[{"name":"점심","hidden":false},{"name":"저녁","hidden":false},{"name":"회식","hidden":false},{"name":"접대","hidden":false},{"name":"예약 권장","hidden":false},{"name":"예약 필수","hidden":false},{"name":"주차 편함","hidden":false},{"name":"조용함","hidden":false}]'::jsonb;
