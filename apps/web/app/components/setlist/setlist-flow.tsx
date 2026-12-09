import type { Setlist } from "@bip/domain";
import { formatDuration } from "@bip/domain";
import { Link } from "react-router-dom";
import { NoteworthyMarker } from "~/components/track/noteworthy-marker";
import { usePreferences } from "~/hooks/use-preferences";
import { CONTENT_LINK_CLASS } from "~/lib/interaction-styles";
import { cn } from "~/lib/utils";
import { buildShowFootnotes } from "./footnotes";
import { countSetlistEncores } from "./set-label";
import { formatSetHeading, PARTIAL_DURATION_MARKER, partialDurationNote, summarizeDurations } from "./setlist-duration";
import { TrackRatingOverlay } from "./track-rating-overlay";

/**
 * The default "flow" rendering of a setlist: each set's tracks inline with
 * segue markers, per-set and total running times, and the footnoted track
 * annotations. Extracted from SetlistCard so this (the bulk of the card body)
 * can be rendered and tested on its own, apart from the rating/attendance/
 * view-toggle machinery around it.
 *
 * Running times are the viewer's `showSetlistTimes` preference; opting out
 * leaves the setlist as a plain list of songs, footnotes and all.
 */
export function SetlistFlow({ setlist }: { setlist: Setlist }) {
  const { showSetlistTimes } = usePreferences();
  const allTracks = setlist.sets.flatMap((set) => set.tracks);
  const { trackFootnoteIndices, orderedFootnotes } = buildShowFootnotes(setlist);

  const encoresInSet = countSetlistEncores(setlist.sets);
  const showDuration = summarizeDurations(allTracks);
  // One regular (non-encore) set reads just "Set" (no number), whether or not
  // an encore follows.
  const isSoleRegularSet = setlist.sets.filter((set) => /^S\d+$/i.test(set.label)).length === 1;
  // A truly single-set show (no encore) also skips the redundant Total — its
  // set time already is the show time.
  const isSoleSet = setlist.sets.length === 1;

  return (
    <>
      <div className="space-y-3 md:space-y-4">
        {setlist.sets.map((set) => {
          const setDuration = summarizeDurations(set.tracks);
          return (
            <div key={setlist.show.id + set.label}>
              <div className="flex items-baseline gap-2">
                <span className="text-base font-medium text-content-text-tertiary">
                  {formatSetHeading(set.label, encoresInSet, isSoleRegularSet)}
                </span>
                {showSetlistTimes && setDuration.known > 0 && (
                  <span
                    className="text-sm text-content-text-tertiary tabular-nums"
                    title={partialDurationNote(setDuration.missing) ?? undefined}
                  >
                    {formatDuration(setDuration.seconds)}
                    {setDuration.missing > 0 && PARTIAL_DURATION_MARKER}
                  </span>
                )}
              </div>
              <div className="text-base pl-4">
                {set.tracks.map((track, i) => (
                  <span key={track.id} className="inline">
                    <TrackRatingOverlay track={track}>
                      <span
                        className={cn(
                          CONTENT_LINK_CLASS,
                          "relative transition-colors text-base",
                          track.allTimer && "font-medium",
                        )}
                      >
                        <NoteworthyMarker
                          track={track}
                          iconClassName="h-3 w-3 md:h-4 md:w-4 inline-block mr-1 transform -translate-y-0.5"
                        />
                        <Link to={`/songs/${track.song?.slug}`}>{track.song?.title}</Link>
                        {trackFootnoteIndices.has(track.id) && (
                          <sup className="text-brand-secondary ml-0.5 font-medium text-xs">
                            {trackFootnoteIndices.get(track.id)?.map((index, markerPosition) => (
                              <span key={index} className={markerPosition > 0 ? "ml-1" : ""}>
                                {index}
                              </span>
                            ))}
                          </sup>
                        )}
                      </span>
                    </TrackRatingOverlay>
                    {i < set.tracks.length - 1 && (
                      <span className="text-content-text-secondary mx-1 font-medium text-base">
                        {track.segue ? " > " : ", "}
                      </span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {showSetlistTimes && showDuration.known > 0 && !isSoleSet && (
        <div className="mt-4 text-sm text-content-text-secondary">
          <span className="font-medium text-content-text-tertiary">Total</span>{" "}
          <span className="tabular-nums">
            {formatDuration(showDuration.seconds)}
            {showDuration.missing > 0 && PARTIAL_DURATION_MARKER}
          </span>
        </div>
      )}
      {showSetlistTimes && showDuration.known > 0 && showDuration.missing > 0 && (
        <div className={cn(isSoleSet ? "mt-4" : "mt-1", "text-xs text-content-text-tertiary")}>
          {PARTIAL_DURATION_MARKER} {partialDurationNote(showDuration.missing)}
        </div>
      )}

      {orderedFootnotes.length > 0 && (
        <div className="mt-6 pt-4 border-t space-y-2">
          {orderedFootnotes.map((footnote) => (
            <div key={`footnote-${footnote.index}`} className="text-sm text-content-text-secondary">
              <sup className="text-brand-secondary">{footnote.index}</sup> {footnote.content}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
