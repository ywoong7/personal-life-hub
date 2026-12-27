alter table google_contacts_connection add column if not exists auto_paused boolean not null default false;
alter table google_contact_links alter column auto_baseline set default '{}'::jsonb;
create table if not exists google_contact_removed (
  account_email text not null,
  resource_name text not null,
  removed_at timestamptz not null default now(),
  primary key (account_email, resource_name)
);
revoke all on google_contact_removed from public;

create or replace function remember_removed_google_link() returns trigger language plpgsql as $$
begin
  insert into google_contact_removed (account_email, resource_name)
    values (old.account_email, old.resource_name) on conflict do nothing;
  return old;
end;
$$;
drop trigger if exists remember_google_link on google_contact_links;
create trigger remember_google_link after delete on google_contact_links
  for each row execute function remember_removed_google_link();
