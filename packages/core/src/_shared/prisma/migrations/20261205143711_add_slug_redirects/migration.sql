-- CreateEnum
CREATE TYPE "slug_entity" AS ENUM ('SHOW', 'SONG', 'VENUE');

-- CreateTable
CREATE TABLE "slug_redirects" (
    "entity_type" "slug_entity" NOT NULL,
    "old_slug" VARCHAR NOT NULL,
    "new_slug" VARCHAR NOT NULL,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "slug_redirects_pkey" PRIMARY KEY ("entity_type","old_slug")
);

-- CreateIndex
CREATE INDEX "idx_slug_redirects_new_slug" ON "slug_redirects"("entity_type", "new_slug");

-- Seed the renames Search Console reported as 404s. The old slugs come from the
-- 2025 sitemap; each target was matched by the shows the old venue slug carried
-- or by title. A row is written only where the target exists and the old slug
-- isn't live, so this is a no-op anywhere the data differs.
INSERT INTO "slug_redirects" ("entity_type", "old_slug", "new_slug")
SELECT r.entity_type::"slug_entity", r.old_slug, r.new_slug
FROM (VALUES
  ('SONG', 'denmark-massive-2', 'denmark-massive'),
  ('SONG', 'gimme-three-steps-2', 'gimme-three-steps'),
  ('SONG', 'scarlet-begonias-2', 'scarlet-begonias'),
  ('SONG', 'humuhumunukunukuapua-a', 'humuhumunukunukuapuaa'),
  ('SONG', 'sister-judy-s-soul-shack', 'sister-judys-soul-shack'),
  ('SONG', 'triumph-reprise', 'triumph'),
  ('VENUE', 'charlottesville-pavilion', 'charlottesville-amphitheatre'),
  ('VENUE', 'holidaze-now-sapphire', 'mayan-holidaze-now-sapphire-resort'),
  ('VENUE', 'house-of-blues-las-vegas-nv', 'house-of-blues-las-vegas'),
  ('VENUE', 'lincoln-theatre-street-stage', 'lincoln-theater'),
  ('VENUE', 'next-decade', 'the-next-decade'),
  ('VENUE', 'river-boat-cajun-queen', 'the-riverboat-cajun-queen'),
  ('VENUE', 'student-center-westfield-state-college', 'westfield-state-college'),
  ('VENUE', 'the-middle-east', 'middle-east-cambridge'),
  ('VENUE', 'the-palace-theatre', 'palace-theater'),
  ('VENUE', 'the-town-ballroom', 'town-ballroom'),
  ('VENUE', 'the-trocadero', 'trocadero'),
  ('VENUE', 'zollman-s-pavilion-buffalo-creek-music-festival-lexington', 'zollman-s-pavilion-buffalo-creek-music-festival')
) AS r(entity_type, old_slug, new_slug)
WHERE (r.entity_type = 'SONG'
       AND EXISTS (SELECT 1 FROM "songs" WHERE "slug" = r.new_slug)
       AND NOT EXISTS (SELECT 1 FROM "songs" WHERE "slug" = r.old_slug))
   OR (r.entity_type = 'VENUE'
       AND EXISTS (SELECT 1 FROM "venues" WHERE "slug" = r.new_slug)
       AND NOT EXISTS (SELECT 1 FROM "venues" WHERE "slug" = r.old_slug))
ON CONFLICT DO NOTHING;
