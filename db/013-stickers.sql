alter table notes add column if not exists title text,
  add column if not exists image_url text;

create table if not exists note_images (
  note_id uuid primary key references notes(id) on delete cascade,
  original bytea not null,
  thumbnail bytea not null,
  mime text not null
);
