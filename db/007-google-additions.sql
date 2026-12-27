create table if not exists google_contact_additions (
  account_email text not null,
  resource_name text not null,
  person_id text not null,
  fingerprint text not null,
  merged_at timestamptz not null default now(),
  primary key (account_email, resource_name),
  foreign key (account_email, person_id)
    references google_contact_links(account_email, person_id) on delete cascade
);
revoke all on google_contact_additions from public;
