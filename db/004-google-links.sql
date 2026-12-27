create table if not exists google_contact_links (
  account_email text not null,
  resource_name text not null,
  person_id text not null references people(id) on delete cascade,
  linked_at timestamptz not null default now(),
  primary key (account_email, resource_name),
  unique (account_email, person_id)
);
revoke all on google_contact_links from public;
