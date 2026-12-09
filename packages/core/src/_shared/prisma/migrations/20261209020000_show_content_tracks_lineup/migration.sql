-- A show's lineup is part of what the public API reports (/shows filters by
-- musician), so adding or removing a musician moves the show's
-- content_updated_at, the same as a setlist edit.

CREATE FUNCTION touch_show_content_on_lineup_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    UPDATE shows SET content_updated_at = now() AT TIME ZONE 'UTC' WHERE id = OLD.show_id;
  END IF;
  IF TG_OP <> 'DELETE' AND (TG_OP = 'INSERT' OR NEW.show_id IS DISTINCT FROM OLD.show_id) THEN
    UPDATE shows SET content_updated_at = now() AT TIME ZONE 'UTC' WHERE id = NEW.show_id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER show_musicians_touch_show_content_updated_at
  AFTER INSERT OR DELETE OR UPDATE OF show_id, musician_id ON show_musicians
  FOR EACH ROW EXECUTE FUNCTION touch_show_content_on_lineup_change();
