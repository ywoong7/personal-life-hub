alter table people add column greeting_target boolean not null default false;

create table person_occasions (
  id uuid primary key default gen_random_uuid(),
  title text not null unique check (btrim(title) <> ''),
  greeting_year integer check (greeting_year between 1900 and 9999),
  greeting_kind text check (greeting_kind in ('신정','설날','추석')),
  check ((greeting_year is null) = (greeting_kind is null)),
  unique (greeting_year, greeting_kind)
);

create table person_events (
  id uuid primary key default gen_random_uuid(),
  occasion_id uuid not null references person_occasions,
  person_id text references people on delete set null,
  person_name text not null check (btrim(person_name) <> ''),
  subject_kind text not null default '개인' check (subject_kind in ('개인','단체','무명')),
  event_type text not null check (event_type in ('축의금','조의금','선물','명절인사','새해인사')),
  direction text not null check (direction in ('received','given')),
  amount integer check (amount > 0),
  event_date date,
  memo text not null default '',
  source_row text unique,
  created_at timestamptz not null default now(),
  check (subject_kind = '개인' or person_id is null),
  check (case when event_type in ('새해인사','명절인사') then
    amount is null and event_date is not null and subject_kind = '개인'
    when event_type = '선물' then true else amount is not null end)
);

create index person_events_person_idx on person_events(person_id);
create unique index person_events_greeting_unique on person_events(occasion_id,person_id,direction)
  where event_type in ('명절인사','새해인사');

create table greeting_targets (
  occasion_id uuid references person_occasions,
  person_id text references people on delete cascade,
  primary key (occasion_id,person_id)
);

revoke all on person_events,person_occasions,greeting_targets from public;