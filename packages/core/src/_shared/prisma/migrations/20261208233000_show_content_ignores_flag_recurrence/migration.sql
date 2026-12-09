-- Stats recomputes rewrite flag_gap, flag_version_gap and flag_previous_show_id on
-- every flagged performance of a song. Those are derived bookkeeping, not setlist
-- content, so they must not move shows.content_updated_at. Flag edits are
-- delete + insert, which still fire.
DROP TRIGGER IF EXISTS "track_flags_touch_show_content_updated_at" ON "track_flags";

CREATE TRIGGER "track_flags_touch_show_content_updated_at"
  AFTER INSERT OR DELETE OR UPDATE OF track_id, flag ON "track_flags"
  FOR EACH ROW EXECUTE FUNCTION touch_show_content_on_track_detail_change();
