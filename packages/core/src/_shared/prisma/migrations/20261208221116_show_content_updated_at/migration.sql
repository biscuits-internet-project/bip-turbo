-- AlterTable
ALTER TABLE "shows" ADD COLUMN     "content_updated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "shows_content_updated_at_idx" ON "shows"("content_updated_at");

-- Start every show at its last known change: the show row or its newest track.
UPDATE "shows"
SET "content_updated_at" = GREATEST(
  "shows"."updated_at",
  COALESCE((SELECT MAX("tracks"."updated_at") FROM "tracks" WHERE "tracks"."show_id" = "shows"."id"), "shows"."updated_at")
);

-- content_updated_at backs the public API's `updated_since`: pollers ask which
-- shows changed since their last check. Triggers rather than service code, so no
-- path that edits a setlist (admin UI, scripts, later migrations) can skip it.
-- Rating recomputes write `shows` too, so only the show's own facts are watched.
CREATE FUNCTION touch_show_content_on_show_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- Fires on writes to the watched columns even when the value is unchanged, so compare.
  IF NEW.slug IS DISTINCT FROM OLD.slug
     OR NEW.date IS DISTINCT FROM OLD.date
     OR NEW.venue_id IS DISTINCT FROM OLD.venue_id
     OR NEW.notes IS DISTINCT FROM OLD.notes
     OR NEW.relisten_url IS DISTINCT FROM OLD.relisten_url
     OR NEW.count_for_stats IS DISTINCT FROM OLD.count_for_stats
     OR NEW.day_order IS DISTINCT FROM OLD.day_order THEN
    NEW.content_updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER shows_touch_content_updated_at
  BEFORE UPDATE OF slug, date, venue_id, notes, relisten_url, count_for_stats, day_order ON shows
  FOR EACH ROW EXECUTE FUNCTION touch_show_content_on_show_update();

-- A track added, removed, moved or edited changes its show's setlist. A track that
-- moves between shows changes both.
CREATE FUNCTION touch_show_content_on_track_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    UPDATE shows SET content_updated_at = now() WHERE id = OLD.show_id;
  END IF;
  IF TG_OP <> 'DELETE' AND (TG_OP = 'INSERT' OR NEW.show_id IS DISTINCT FROM OLD.show_id) THEN
    UPDATE shows SET content_updated_at = now() WHERE id = NEW.show_id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER tracks_touch_show_content_updated_at
  AFTER INSERT OR UPDATE OR DELETE ON tracks
  FOR EACH ROW EXECUTE FUNCTION touch_show_content_on_track_change();

-- Footnotes (annotations) and performance flags are part of the published setlist.
CREATE FUNCTION touch_show_content_on_track_detail_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    UPDATE shows SET content_updated_at = now()
    WHERE id = (SELECT show_id FROM tracks WHERE id = OLD.track_id);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    UPDATE shows SET content_updated_at = now()
    WHERE id = (SELECT show_id FROM tracks WHERE id = NEW.track_id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER annotations_touch_show_content_updated_at
  AFTER INSERT OR UPDATE OR DELETE ON annotations
  FOR EACH ROW EXECUTE FUNCTION touch_show_content_on_track_detail_change();

CREATE TRIGGER track_flags_touch_show_content_updated_at
  AFTER INSERT OR UPDATE OR DELETE ON track_flags
  FOR EACH ROW EXECUTE FUNCTION touch_show_content_on_track_detail_change();
