-- The public API's show payload carries each track's song title and slug and the
-- venue's name, slug, city, state and country, so renaming a song or a venue
-- changes those shows for an `updated_since` poller. The WHEN clauses skip writes
-- that leave the published columns unchanged (stats recomputes update songs).

CREATE FUNCTION touch_show_content_on_song_rename() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE shows SET content_updated_at = now()
  WHERE id IN (SELECT show_id FROM tracks WHERE song_id = NEW.id);
  RETURN NULL;
END;
$$;

CREATE TRIGGER songs_touch_show_content_updated_at
  AFTER UPDATE OF title, slug ON songs
  FOR EACH ROW
  WHEN (OLD.title IS DISTINCT FROM NEW.title OR OLD.slug IS DISTINCT FROM NEW.slug)
  EXECUTE FUNCTION touch_show_content_on_song_rename();

CREATE FUNCTION touch_show_content_on_venue_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE shows SET content_updated_at = now() WHERE venue_id = NEW.id;
  RETURN NULL;
END;
$$;

CREATE TRIGGER venues_touch_show_content_updated_at
  AFTER UPDATE OF name, slug, city, state, country ON venues
  FOR EACH ROW
  WHEN (
    OLD.name IS DISTINCT FROM NEW.name
    OR OLD.slug IS DISTINCT FROM NEW.slug
    OR OLD.city IS DISTINCT FROM NEW.city
    OR OLD.state IS DISTINCT FROM NEW.state
    OR OLD.country IS DISTINCT FROM NEW.country
  )
  EXECUTE FUNCTION touch_show_content_on_venue_change();
