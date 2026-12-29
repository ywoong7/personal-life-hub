alter table google_contact_links add column if not exists label_baseline jsonb;
alter table google_contacts_connection add column if not exists labels_enabled boolean not null default false;
