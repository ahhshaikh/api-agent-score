import { createFileRoute, Link } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";

export const Route = createFileRoute("/roadmap")({
  head: () => ({
    meta: [
      { title: "Roadmap — A[P]Iaudit" },
      { name: "description", content: "The 10 AI-readiness dimensions A[P]Iaudit audits — shipped and coming." },
      { property: "og:title", content: "Roadmap — A[P]Iaudit" },
      { property: "og:description", content: "What's shipped, what's next." },
    ],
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
            a[p]iaudit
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
    </div>
  );
}