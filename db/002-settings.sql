alter table tags add column if not exists position integer;
create table if not exists hub_password (singleton boolean primary key default true check(singleton), password_hash text, version integer not null default 0);
insert into hub_password(singleton) values(true) on conflict do nothing;
revoke all on hub_password from public;
