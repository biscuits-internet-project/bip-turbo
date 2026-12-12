-- The public API reports each track's duration, and durations are usually
-- resolved from nugs or archive.org days after the show. Count a duration change
-- as a setlist edit so clients polling `updated_since` pick it up.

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
     AND NEW.all_timer IS NOT DISTINCT FROM OLD.all_timer
     AND NEW.duration IS NOT DISTINCT FROM OLD.duration THEN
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
