-- Votes rewrite tracks too (average_rating, ratings_count, the calibrated
-- columns), and so does the gap/duration bookkeeping. None of that is the
-- published setlist, so a track update only counts when a setlist column moves.
-- Inserts and deletes always count.
CREATE OR REPLACE FUNCTION touch_show_content_on_track_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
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
    UPDATE shows SET content_updated_at = now() WHERE id = OLD.show_id;
  END IF;
  IF TG_OP <> 'DELETE' AND (TG_OP = 'INSERT' OR NEW.show_id IS DISTINCT FROM OLD.show_id) THEN
    UPDATE shows SET content_updated_at = now() WHERE id = NEW.show_id;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER tracks_touch_show_content_updated_at ON tracks;

CREATE TRIGGER tracks_touch_show_content_updated_at
  AFTER INSERT OR DELETE OR UPDATE OF show_id, song_id, set, position, segue, note, all_timer ON tracks
  FOR EACH ROW EXECUTE FUNCTION touch_show_content_on_track_change();
