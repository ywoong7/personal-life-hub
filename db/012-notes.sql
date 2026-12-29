create table if not exists public.notes (
  id uuid primary key,
  kind text not null check (kind in ('memo','todo','link')),
  content text not null check (length(trim(content)) between 1 and 10000),
  url text,
  tags text[] not null default '{}',
  due_date date,
  is_done boolean not null default false,
  is_pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  check (kind <> 'link' or url is not null),
  check (kind = 'todo' or (due_date is null and not is_done))
);
