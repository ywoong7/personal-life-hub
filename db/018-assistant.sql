create table if not exists assistant_proposals (
  id uuid primary key,
  session_hash text not null,
  expires_at timestamptz not null default now() + interval '10 minutes',
  state text not null default 'pending' check (state in ('pending','executing','done','cancelled','conflict','expired','retry')),
  payload jsonb
);
create index if not exists assistant_expiry on assistant_proposals(expires_at);
revoke all on assistant_proposals from public;
