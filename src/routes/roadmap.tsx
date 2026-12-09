import { createFileRoute, Link } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { SiteFooter } from "@/components/site-footer";
import { SITE_URL } from "@/lib/site";

const ROADMAP_TITLE = "Roadmap: what A[P]Iaudit scores and what comes next";
const ROADMAP_DESCRIPTION =
  "The AI-agent-readiness dimensions A[P]Iaudit scores today and the ones planned next: pagination, idempotency, discoverability files, hallucination-prone fields.";

export const Route = createFileRoute("/roadmap")({
  head: () => ({
    meta: [
      { title: ROADMAP_TITLE },
      { name: "description", content: ROADMAP_DESCRIPTION },
      { property: "og:title", content: ROADMAP_TITLE },
      { property: "og:description", content: ROADMAP_DESCRIPTION },
      { property: "og:url", content: `${SITE_URL}/roadmap` },
      { name: "twitter:title", content: ROADMAP_TITLE },
      { name: "twitter:description", content: ROADMAP_DESCRIPTION },
    ],
    links: [{ rel: "canonical", href: `${SITE_URL}/roadmap` }],
  }),
  component: Roadmap,
});

const ITEMS = [
  { name: "Description Coverage & Quality", status: "shipped" },
  { name: "Example Coverage", status: "shipped" },
  { name: "Naming Consistency", status: "shipped" },
  { name: "Auth Clarity", status: "shipped" },
  { name: "Error Model Consistency", status: "shipped" },
  { name: "Pagination & Filter Pattern Uniformity", status: "coming" },
  { name: "Idempotency Signals", status: "coming" },
  { name: "Discoverability Artifacts (llms.txt, MCP server)", status: "coming" },
  { name: "Hallucination-Prone Fields", status: "coming" },
  { name: "TBD", status: "coming" },
];

function Roadmap() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link to="/" className="font-mono text-sm font-semibold tracking-tight">
            A[P]Iaudit
          </Link>
          <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">
            Home
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-16">
        <h1 className="text-3xl font-semibold tracking-tight">Roadmap</h1>
        <p className="mt-3 text-muted-foreground">
          Ten dimensions of API AI-agent-readiness, shipping incrementally.
        </p>
        <div className="mt-8 grid gap-3">
          {ITEMS.map((it, i) => (
            <Card key={it.name} className="flex items-center justify-between p-4">
              <div className="flex items-baseline gap-3">
                <span className="font-mono text-xs text-muted-foreground">D{i + 1}</span>
                <span>{it.name}</span>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                  it.status === "shipped"
                    ? "bg-green-500/10 text-green-500"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {it.status}
              </span>
            </Card>
          ))}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}