import { Code2 } from "lucide-react";
import type { MetaFunction } from "react-router";
import { Link } from "react-router-dom";
import { ContactDialog } from "~/components/contact/contact-dialog";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { CodeBlock } from "~/components/ui/code-block";
import { TEXT_LINK_CLASS } from "~/lib/interaction-styles";
import { RATE_LIMIT_DEFAULTS } from "~/lib/rate-limit-defaults";

export const meta: MetaFunction = () => [
  { title: "Developers - Biscuits Internet Project" },
  {
    name: "description",
    content: "A read-only JSON API for Disco Biscuits shows, setlists, songs and venues.",
  },
];

const API_BASE = "https://discobiscuits.net/api/v1";
const SPEC_URL = "/api/v1/openapi.json";
const ATTRIBUTION = "Setlist data from the Biscuits Internet Project (discobiscuits.net)";

const CURL_EXAMPLE = `curl ${API_BASE}/shows?year=1999 \\
  -H "Authorization: Bearer $DISCOBISCUITS_API_KEY"`;

const FETCH_EXAMPLE = `const response = await fetch("${API_BASE}/shows/1999-12-31", {
  headers: {
    Authorization: \`Bearer \${process.env.DISCOBISCUITS_API_KEY}\`,
    "User-Agent": "my-app/1.0 (you@example.com)",
  },
});
const { data } = await response.json();`;

const POLL_EXAMPLE = `curl "${API_BASE}/shows?updated_since=2026-12-01T00:00:00Z" \\
  -H "Authorization: Bearer $DISCOBISCUITS_API_KEY"`;

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card variant="panel" className="mb-8">
      <CardHeader className="space-y-1">
        <CardTitle>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="space-y-4 text-content-text-secondary">{children}</CardContent>
    </Card>
  );
}

export default function Developers() {
  return (
    <div className="container mx-auto px-4 py-10 max-w-4xl">
      <div className="text-center mb-12">
        <div className="inline-flex items-center justify-center p-3 mb-5 rounded-full bg-brand-secondary/20">
          <Code2 className="h-8 w-8 text-brand-secondary" />
        </div>
        <h1 className="text-4xl font-bold tracking-tight mb-4">Developers</h1>
        <p className="text-xl text-content-text-secondary max-w-2xl mx-auto leading-relaxed">
          A read-only JSON API for Disco Biscuits shows, setlists, songs and venues, free for non-commercial projects.
        </p>
      </div>

      <Section title="REST API or MCP?">
        <p>
          Use this REST API for apps, websites and services that fetch data on their own schedule. If you want an AI
          assistant like Claude to answer questions about the band, connect it to our{" "}
          <Link to="/mcp-info" className={TEXT_LINK_CLASS}>
            MCP server
          </Link>{" "}
          instead.
        </p>
      </Section>

      <Section title="Getting a key" description="Every request needs a personal API key">
        <p>
          Create a key under Settings on{" "}
          <Link to="/profile" className={TEXT_LINK_CLASS}>
            your profile
          </Link>{" "}
          and send it in the <code>Authorization</code> header. The same key works for MCP. Keep it on your server: the
          API doesn't allow calls from browsers, because a key in a web page is a key anyone can copy.
        </p>
        <CodeBlock code={CURL_EXAMPLE} language="bash" />
        <CodeBlock code={FETCH_EXAMPLE} language="javascript" />
      </Section>

      <Section title="Limits">
        <p>
          Each account gets {RATE_LIMIT_DEFAULTS.v1} requests a minute, shared by all of its keys. Search and segue
          lookups have their own budget of {RATE_LIMIT_DEFAULTS.search} requests a minute. Filtered catalog listings
          (song filters, performance filters, and the photo, video and source filters on shows) also count against{" "}
          {RATE_LIMIT_DEFAULTS.filteredListing} filtered listings a minute, because each new combination recomputes the
          whole catalog. Every response says where you stand:
        </p>
        <ul className="list-disc pl-6 space-y-1">
          <li>
            <code>RateLimit-Limit</code>: requests allowed this minute
          </li>
          <li>
            <code>RateLimit-Remaining</code>: requests left
          </li>
          <li>
            <code>RateLimit-Reset</code>: seconds until the budget resets
          </li>
        </ul>
        <p>
          Over the limit you get a <code>429</code> with a <code>Retry-After</code> header. Wait that many seconds
          before trying again. Don't spread requests across extra accounts or keys to get around the limits. Need more
          for a project?{" "}
          <ContactDialog>
            <button type="button" className={TEXT_LINK_CLASS}>
              Get in touch
            </button>
          </ContactDialog>
          .
        </p>
      </Section>

      <Section title="Being a good neighbor">
        <ul className="list-disc pl-6 space-y-2">
          <li>Cache what you fetch. Setlists from years ago don't change often.</li>
          <li>
            To stay current, poll with <code>updated_since</code> instead of downloading everything again. It returns
            shows whose details, lineup or setlist changed since the time you give. A time before the API launched in
            December 2026 can also return shows whose setlists didn't change.
          </li>
          <li>
            Ask from a few minutes before your previous poll, not its exact time. An edit is stamped when it starts
            saving, so one that finishes while you poll can carry a slightly earlier time and fall between your polls.
          </li>
          <li>
            Send times in UTC ending in <code>Z</code>. An offset like <code>+05:00</code> needs its <code>+</code>{" "}
            encoded as <code>%2B</code>, or it arrives as a space and the request is rejected.
          </li>
          <li>
            Send a <code>User-Agent</code> that names your app and how to reach you, so we can get in touch before
            blocking anything.
          </li>
        </ul>
        <CodeBlock code={POLL_EXAMPLE} language="bash" />
      </Section>

      <Section title="Credit and terms" description="Required for every project that uses the API">
        <p>Show this line, linked to discobiscuits.net, wherever you display the data:</p>
        <p className="font-semibold text-content-text-primary">
          <a href="https://discobiscuits.net" className={TEXT_LINK_CLASS}>
            {ATTRIBUTION}
          </a>
        </p>
        <p>
          The API is for non-commercial use. Before using it for anything you charge for, run ads on, or sell,{" "}
          <ContactDialog>
            <button type="button" className={TEXT_LINK_CLASS}>
              ask us
            </button>
          </ContactDialog>{" "}
          and get our OK in writing. Don't resell the data or redistribute it as a dataset. Keys are personal, so don't
          share them. We may change, limit or end the API, and may revoke any key, at any time. The full rules are in
          our{" "}
          <Link to="/terms" className={TEXT_LINK_CLASS}>
            terms
          </Link>
          .
        </p>
      </Section>

      <Section title="What's not in the API">
        <ul className="list-disc pl-6 space-y-2">
          <li>Anything about users: accounts, personal ratings, attendance or reviews.</li>
          <li>Song lyrics, tabs and other song text. The songwriters own them.</li>
          <li>
            Deleted shows. <code>updated_since</code> can't report a show that no longer exists. Deletions are rare.
          </li>
          <li>
            Rating changes. Ratings move with every vote without changing <code>updated_since</code>, so fetch a show
            again if you need its current rating.
          </li>
        </ul>
      </Section>

      <Section title="Versioning">
        <p>
          Version 1 only ever gains fields and endpoints. Anything that would break an existing app ships as version 2,
          announced here ahead of time.
        </p>
        <ul className="list-disc pl-6">
          <li>December 2026: version 1 released.</li>
        </ul>
      </Section>

      <Section title="Reference" description="Every endpoint, parameter and field">
        <p>
          The full reference is an OpenAPI document at{" "}
          <a href={SPEC_URL} className={TEXT_LINK_CLASS}>
            {SPEC_URL}
          </a>
          . Import it into Postman, Insomnia or any OpenAPI viewer to browse the endpoints and try requests, or use it
          to generate a client in your language.
        </p>
      </Section>
    </div>
  );
}
