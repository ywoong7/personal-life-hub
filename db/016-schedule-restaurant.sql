alter table schedules add column if not exists restaurant_id text
  references restaurants(id) on delete set null;
