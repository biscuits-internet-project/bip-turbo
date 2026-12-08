-- content_updated_at is a timestamp without time zone that Prisma reads and
-- compares as UTC. now() in such a column records the session's local time, so
-- on a server whose TimeZone isn't UTC every `updated_since` comparison would be
-- off by the offset. Stamp UTC explicitly everywhere the column is written,
-- including inserts (instead of the column default), so the setting can't matter.

CREATE OR REPLACE FUNCTION touch_show_content_on_show_update() RETURNS trigger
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
    NEW.content_updated_at := now() AT TIME ZONE 'UTC';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION touch_show_content_on_track_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- Rating recomputes rewrite average_rating on tracks; only setlist columns count.
  IF TG_OP = 'UPDATE'
     AND NEW.show_id IS NOT DISTINCT FROM OLD.show_id
     AND NEW.song_id IS NOT DISTINCT FROM OLD.song_id
     AND NEW.set IS NOT DISTINCT FROM OLD.set
     AND NEW.position IS NOT DISTINCT FROM OLD.position
     AND NEW.segue IS NOT DISTINCT FROM OLD.segue
     AND NEW.note IS NOT DISTINCT FROM OLD.note
     AND NEW.all_timer IS NOT DISTINCT FROM OLD.all_timer THEN
    RETURN NULL;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    UPDATE shows SET content_updated_at = now() AT TIME ZONE 'UTC' WHERE id = OLD.show_id;
  END IF;
  IF TG_OP <> 'DELETE' AND (TG_OP = 'INSERT' OR NEW.show_id IS DISTINCT FROM OLD.show_id) THEN
    UPDATE shows SET content_updated_at = now() AT TIME ZONE 'UTC' WHERE id = NEW.show_id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION touch_show_content_on_track_detail_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    UPDATE shows SET content_updated_at = now() AT TIME ZONE 'UTC'
    WHERE id = (SELECT show_id FROM tracks WHERE id = OLD.track_id);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    UPDATE shows SET content_updated_at = now() AT TIME ZONE 'UTC'
    WHERE id = (SELECT show_id FROM tracks WHERE id = NEW.track_id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION touch_show_content_on_song_rename() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE shows SET content_updated_at = now() AT TIME ZONE 'UTC'
  WHERE id IN (SELECT show_id FROM tracks WHERE song_id = NEW.id);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION touch_show_content_on_venue_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE shows SET content_updated_at = now() AT TIME ZONE 'UTC' WHERE venue_id = NEW.id;
  RETURN NULL;
END;
$$;

CREATE FUNCTION stamp_show_content_on_insert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.content_updated_at := now() AT TIME ZONE 'UTC';
  RETURN NEW;
END;
$$;

CREATE TRIGGER shows_stamp_content_updated_at_on_insert
  BEFORE INSERT ON shows
  FOR EACH ROW EXECUTE FUNCTION stamp_show_content_on_insert();
