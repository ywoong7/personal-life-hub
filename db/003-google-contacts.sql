create table if not exists google_contacts_connection (
  singleton boolean primary key default true check (singleton),
  account_email text not null,
  encrypted_token text not null
);
revoke all on google_contacts_connection from public;
