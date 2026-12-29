create table if not exists calendar_connection(
  singleton boolean primary key default true check(singleton),
  refresh_token text not null
);
create table if not exists schedules(
  id text primary key,
  version integer not null default 1,
  data jsonb not null
);
