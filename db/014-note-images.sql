BEGIN;

ALTER TABLE public.note_images
  ADD COLUMN image_id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN position smallint NOT NULL DEFAULT 1,
  DROP CONSTRAINT note_images_pkey,
  ADD PRIMARY KEY (image_id),
  ADD UNIQUE (note_id, position),
  ADD CHECK (position BETWEEN 1 AND 5);

CREATE TABLE public.pending_note_images (
  image_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL,
  original bytea NOT NULL,
  thumbnail bytea NOT NULL,
  mime text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

UPDATE public.notes n SET image_url = '/api/notes?image=' || i.image_id
FROM public.note_images i WHERE i.note_id = n.id;

COMMIT;
