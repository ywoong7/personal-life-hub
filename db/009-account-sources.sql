alter table google_contacts_connection drop constraint if exists google_source_valid;
alter table google_contacts_connection add constraint google_source_valid
  check (length(trim(source_name)) between 1 and 40);
insert into tags(kind,name)
  select 'sourceTags', name from unnest(array['기본','부동산','제네바','두바이']) as name
  on conflict (kind,name) do nothing;
insert into tags(kind,name)
  select 'sourceTags',source_name from google_contacts_connection on conflict (kind,name) do nothing;
update hub_state set revision=revision+1;
