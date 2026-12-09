import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { startAudit } from "@/lib/audit.functions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { SiteFooter } from "@/components/site-footer";
import { SCORING_ESSAY_URL, SITE_URL } from "@/lib/site";

const HOME_TITLE = "A[P]Iaudit: is your API ready for AI agents?";
const HOME_DESCRIPTION =
  "Paste an OpenAPI 3 spec URL or file. A[P]Iaudit scores it 0 to 100 on five AI-agent-readiness dimensions and names the top fix for each. Free, no signup.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: HOME_TITLE },
      { name: "description", content: HOME_DESCRIPTION },
      { property: "og:title", content: HOME_TITLE },
      { property: "og:description", content: HOME_DESCRIPTION },
      { property: "og:url", content: `${SITE_URL}/` },
      { name: "twitter:title", content: HOME_TITLE },
      { name: "twitter:description", content: HOME_DESCRIPTION },
    ],
    links: [{ rel: "canonical", href: `${SITE_URL}/` }],
  }),
  component: Landing,
});

const EXAMPLES = [
  {
    label: "Try Stripe",
    url: "https://raw.githubusercontent.com/stripe/openapi/master/openapi/spec3.json",
  },
  {
    label: "Try GitHub",
    url: "https://raw.githubusercontent.com/github/rest-api-description/main/descriptions/api.github.com/api.github.com.json",
  },
  { label: "Try PayPal", url: "" },
];

const DIMENSIONS = [
  {
    name: "Description Coverage & Quality",
    blurb:
      "What share of operations are described, and how usable are those descriptions for an LLM writing integration code?",
  },
  {
    name: "Example Coverage",
    blurb:
      "Do request bodies, response schemas, and complex parameters carry concrete examples agents can mimic?",
  },
  {
    name: "Naming Consistency",
    blurb:
      "Predictable case style, resource-noun paths, plural conventions, and uniform parameter names across endpoints.",
  },
  {
    name: "Auth Clarity",
    blurb:
      "Are security schemes declared, described, and consistently referenced per operation — with scopes explained?",
  },
  {
    name: "Error Model",
    blurb:
      "Are 4xx/5xx responses documented with a consistent, typed error schema agents can parse and react to?",
  },
];

function Landing() {
  const navigate = useNavigate();
  const startFn = useServerFn(startAudit);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const onFile = async (f: File) => {
    if (f.size > 25 * 1024 * 1024) {
      toast.error("File over 25MB.");
      return;
    }
    const text = await f.text();
    setInput(text);
    toast.success(`Loaded ${f.name} (${(f.size / 1024).toFixed(0)} KB)`);
  };

  const submit = async () => {
    const v = input.trim();
    if (!v) {
      toast.error("Paste a URL or spec first.");
      return;
    }
    setBusy(true);
    try {
      const isUrl = /^https?:\/\//i.test(v);
      const res = await startFn({ data: isUrl ? { url: v } : { body: v } });
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      if ("id" in res) navigate({ to: "/audit/$id", params: { id: res.id } });
    } catch (e: any) {
      toast.error(e?.message ?? "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link to="/" className="font-mono text-sm font-semibold tracking-tight">
            A[P]Iaudit
          </Link>
          <nav className="flex gap-5 text-sm text-muted-foreground">
            <Link to="/roadmap" className="hover:text-foreground">
              Roadmap
            </Link>
            <a
              href="https://ahshaikh.com"
              target="_blank"
              rel="noreferrer"
              className="hover:text-foreground"
            >
              About
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-20">
        <h1 className="text-4xl font-semibold tracking-tight md:text-5xl">
          Is your API ready for AI agents?
        </h1>
        <p className="mt-4 text-lg text-muted-foreground">
          Paste an OpenAPI spec URL (or the spec itself). Get a 0–100 AI-readiness score in
          ~30 seconds, with concrete fixes ranked by impact.
        </p>

        <div className="mt-8">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="https://example.com/openapi.json   — or paste JSON / YAML directly"
            className="min-h-32 font-mono text-sm"
            disabled={busy}
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button onClick={submit} disabled={busy} size="lg">
              {busy ? "Auditing…" : "Audit"}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,.yaml,.yml,application/json,text/yaml"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onFile(f);
                e.target.value = "";
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            >
              Upload file
            </Button>
            <span className="ml-2 text-sm text-muted-foreground">or try:</span>
            {EXAMPLES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                disabled={busy || !ex.url}
                onClick={() => setInput(ex.url)}
                className="rounded-full border px-3 py-1 text-xs text-muted-foreground transition hover:border-foreground hover:text-foreground disabled:opacity-40"
              >
                {ex.label}
                {!ex.url && " (soon)"}
              </button>
            ))}
          </div>
        </div>

        <section className="mt-20">
          <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
            What we measure
          </h2>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {DIMENSIONS.map((d, i) => (
              <Card key={d.name} className="p-5">
                <div className="font-mono text-xs text-muted-foreground">D{i + 1}</div>
                <h3 className="mt-1 font-semibold">{d.name}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{d.blurb}</p>
              </Card>
            ))}
          </div>
          <p className="mt-4 text-sm text-muted-foreground">
            More dimensions coming —{" "}
            <Link to="/roadmap" className="underline underline-offset-4">
              see roadmap
            </Link>
            .
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            How each dimension is scored, and where the grader can be wrong:{" "}
            <a
              href={SCORING_ESSAY_URL}
              target="_blank"
              rel="noopener"
              className="underline underline-offset-4"
            >
              What makes an API AI-agent-ready
            </a>
            .
          </p>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
