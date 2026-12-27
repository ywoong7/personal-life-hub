alter table google_contact_links
  add column if not exists auto_baseline jsonb,
  add column if not exists auto_status text,
  add column if not exists auto_checked timestamptz;
