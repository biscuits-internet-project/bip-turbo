import { Link } from "react-router-dom";
import { cardVariants } from "~/components/ui/card";
import { publicLoader } from "~/lib/base-loaders";

// Add a loader function
export const loader = publicLoader<void>(async () => {});

// Define metadata for the route
export function meta() {
  return [
    { title: "Music Terminology | Biscuits Internet Project" },
    {
      name: "description",
      content: "Inverted I-Man? Dyslexic Munchkin?? Dub Dribble??? WHAT DOES IT ALL MEAN?",
    },
    {
      property: "og:image",
      content: "https://pub-6aa5e67069a14fc286677addbdd10c65.r2.dev/public//music.jpg",
    },
  ];
}

export default function Music() {
  return (
    <div>
      <div className="space-y-6 md:space-y-8">
        <div className="flex items-center justify-between">
          <h1 className="page-heading">MUSIC TERMINOLOGY</h1>
        </div>

        <div className={cardVariants({ variant: "panel", className: "rounded-lg shadow-md p-6 mb-8" })}>
          <h2 id="inverted" className="text-2xl font-semibold text-brand-secondary mb-4 scroll-mt-24">
            Inverted
          </h2>
          <p className="text-content-text-secondary mb-4">
            Inverted songs are played with the sections in reverse order. For example, if a song normally has an A-B-C
            structure, the inverted version would be played C-B-A. This technique creates a fresh take on familiar
            compositions while maintaining the core elements that fans recognize.
          </p>
          <p className="text-content-text-secondary mb-4">
            The Disco Biscuits have been playing inverted versions of their songs since the late 1990s. This approach
            showcases their musical versatility and keeps their live performances dynamic and unpredictable.
          </p>
          <p className="text-content-text-secondary mb-4">
            Inverted songs are typically noted in setlists with an "inv" or "inverted" designation after the song title.
          </p>

          <h3 className="text-xl font-semibold mb-3 mt-6 text-brand-secondary">Examples:</h3>
          <ul className="list-disc pl-6 mb-4 text-content-text-secondary">
            <li>Helicopters (inverted)</li>
            <li>Mindless Dribble (inverted)</li>
            <li>Spaga (inverted)</li>
            <li>Astronaut (inverted)</li>
          </ul>

          <h3 className="text-xl font-semibold mb-3 mt-6 text-brand-secondary">Shows:</h3>
          <ul className="list-disc pl-6 mb-4">
            <li>
              <Link
                to="/shows/2025-07-11-the-strand-theater-providence-ri"
                className="text-brand-primary hover:text-brand-secondary hover:underline"
              >
                07/11/2025 - The Strand Theater, Providence, RI
              </Link>{" "}
              - Features an inverted "Helicopters"
            </li>
            <li>
              <Link
                to="/shows/2025-07-10-summer-stage-at-tree-house-charlton-ma"
                className="text-brand-primary hover:text-brand-secondary hover:underline"
              >
                07/10/2025 - Summer Stage at Tree House, South Deerfield, MA
              </Link>{" "}
              - Features an inverted "Astronaut"
            </li>
          </ul>
        </div>

        <div className={cardVariants({ variant: "panel", className: "rounded-lg shadow-md p-6 mb-8" })}>
          <h2 id="dyslexic" className="text-2xl font-semibold text-brand-secondary mb-4 scroll-mt-24">
            Dyslexic
          </h2>
          <p className="text-content-text-secondary mb-4">
            Dyslexic versions involve playing the song's sections in a scrambled order, rather than simply reversing
            them as in inverted versions. This creates an even more unpredictable and challenging arrangement that tests
            the band's improvisational skills and communication.
          </p>
          <p className="text-content-text-secondary mb-4">
            For example, if a song normally has an A-B-C-D structure, a dyslexic version might be played as C-A-D-B.
            This approach creates a disorienting yet fascinating listening experience for fans familiar with the
            original compositions.
          </p>
          <p className="text-content-text-secondary mb-4">
            Dyslexic versions are less common than inverted versions but equally beloved by fans.
          </p>

          <h3 className="text-xl font-semibold mb-3 mt-6 text-brand-secondary">Examples:</h3>
          <ul className="list-disc pl-6 mb-4 text-content-text-secondary">
            <li>Basis for a Day (dyslexic)</li>
          </ul>

          <h3 className="text-xl font-semibold mb-3 mt-6 text-brand-secondary">Shows:</h3>
          <ul className="list-disc pl-6 mb-4">
            <li>
              <Link
                to="/shows/2025-08-22-ardmore-music-hall-ardmore-pa"
                className="text-brand-primary hover:text-brand-secondary hover:underline"
              >
                08/22/2025 - Ardmore Music Hall, Ardmore, PA
              </Link>{" "}
              - Features a dyslexic "Basis for a Day"
            </li>
            <li>
              <Link
                to="/shows/2009-07-18-indian-lookout-country-club-mariaville-ny"
                className="text-brand-primary hover:text-brand-secondary hover:underline"
              >
                07/18/2009 - Camp Bisco 8, Mariaville, NY
              </Link>{" "}
              - Features a dyslexic "Save the Robots"
            </li>
          </ul>
        </div>

        <div className={cardVariants({ variant: "panel", className: "rounded-lg shadow-md p-6 mb-8" })}>
          <h2 className="text-2xl font-semibold text-brand-secondary mb-4">Palindrome</h2>
          <p className="text-content-text-secondary mb-4">
            Palindrome versions are played with the sections in a mirror-like structure. For example, if a song normally
            has an A-B-C structure, the palindrome version would be played A-B-C-B-A. This creates a symmetrical
            arrangement that builds to a central point before returning to the beginning.
          </p>
        </div>

        <div className={cardVariants({ variant: "panel", className: "rounded-lg shadow-md p-6 mb-8" })}>
          <h2 className="text-2xl font-semibold text-brand-secondary mb-4">Techno</h2>
          <p className="text-content-text-secondary mb-4">
            In 2003 and 2004, the band experimented with techno versions of their songs, particularly during shows where
            they performed as "The Perfume." These versions featured electronic arrangements with drum machines and
            synthesizers taking a more prominent role.
          </p>
          <p className="text-content-text-secondary mb-4">
            <Link to="/shows/year/2003" className="text-brand-primary hover:text-brand-secondary hover:underline">
              2003
            </Link>{" "}
            and{" "}
            <Link to="/shows/year/2004" className="text-brand-primary hover:text-brand-secondary hover:underline">
              2004
            </Link>{" "}
            were particularly notable years for these techno experiments, with songs like "I-Man" and "7-11" receiving
            the techno treatment.
          </p>
        </div>
      </div>
    </div>
  );
}
