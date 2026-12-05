-- Record every slug change on shows, songs and venues in slug_redirects, so the
-- old URL answers with a 301 instead of a 404. A trigger rather than service code
-- so no path that renames a record (admin edits, scripts, later migrations) can
-- skip it.
--
-- Chains collapse as they're written: redirects that pointed at the old slug are
-- repointed at the new one, so every old URL is one hop from the live page. A
-- redirect *from* the new slug is dropped, since that slug is live again (a rename
-- back would otherwise loop).
CREATE FUNCTION record_slug_redirect() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  kind slug_entity := TG_ARGV[0]::slug_entity;
BEGIN
  IF OLD.slug IS NULL OR NEW.slug IS NULL OR OLD.slug = NEW.slug THEN
    RETURN NULL;
  END IF;

  DELETE FROM slug_redirects WHERE entity_type = kind AND old_slug = NEW.slug;
  UPDATE slug_redirects SET new_slug = NEW.slug WHERE entity_type = kind AND new_slug = OLD.slug;
  INSERT INTO slug_redirects (entity_type, old_slug, new_slug)
  VALUES (kind, OLD.slug, NEW.slug)
  ON CONFLICT (entity_type, old_slug) DO UPDATE SET new_slug = EXCLUDED.new_slug;

  RETURN NULL;
END;
$$;

CREATE TRIGGER shows_record_slug_redirect
  AFTER UPDATE OF slug ON shows
  FOR EACH ROW EXECUTE FUNCTION record_slug_redirect('SHOW');

CREATE TRIGGER songs_record_slug_redirect
  AFTER UPDATE OF slug ON songs
  FOR EACH ROW EXECUTE FUNCTION record_slug_redirect('SONG');

CREATE TRIGGER venues_record_slug_redirect
  AFTER UPDATE OF slug ON venues
  FOR EACH ROW EXECUTE FUNCTION record_slug_redirect('VENUE');
