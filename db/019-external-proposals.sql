alter table assistant_proposals
  add column if not exists request_id text,
  add column if not exists request_hash text,
  add column if not exists result_id text;
create unique index if not exists assistant_external_request
  on assistant_proposals(session_hash, request_id) where request_id is not null;
