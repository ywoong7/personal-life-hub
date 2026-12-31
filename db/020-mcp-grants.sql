create table if not exists mcp_grants (
  id uuid primary key default gen_random_uuid(),
  client_id text not null,
  resource text not null,
  scope text not null,
  password_version integer not null,
  code_hash text unique,
  challenge text,
  code_expires_at timestamptz not null default now() + interval '5 minutes',
  access_hash text unique,
  access_expires_at timestamptz,
  refresh_hash text unique,
  refresh_expires_at timestamptz
);
revoke all on mcp_grants from public;
