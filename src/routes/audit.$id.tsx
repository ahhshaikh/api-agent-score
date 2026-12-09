import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getAudit, subscribe } from "@/lib/audit.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { SiteFooter } from "@/components/site-footer";

export const Route = createFileRoute("/audit/$id")({
  loader: async ({ params }) => {
    return await getAudit({ data: { id: params.id } });
  },
  head: ({ loaderData }) => {
    const title = loaderData?.spec_title ?? "Audit";
    const score = loaderData?.overall_score;
    const t = score != null ? `${title} — ${score}/100 · A[P]Iaudit` : `${title} · A[P]Iaudit`;
    return {
      meta: [
        { title: t },
        { name: "description", content: `AI-readiness audit for ${title}.` },
        { property: "og:title", content: t },
        { property: "og:description", content: `AI-readiness score and breakdown for ${title}.` },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: AuditPage,
  errorComponent: ({ error }) => (
    <div className="mx-auto max-w-2xl px-6 py-20">
      <h1 className="text-xl font-semibold">Couldn't load this audit</h1>
      <p className="mt-2 text-sm text-muted-foreground">{error.message}</p>
      <Link to="/" className="mt-6 inline-block underline">
        Run another audit
      </Link>
    </div>
  ),
});

function scoreColor(score: number | null | undefined) {
  if (score == null) return "text-muted-foreground";
  if (score < 40) return "text-red-500";
  if (score < 70) return "text-amber-500";
  return "text-green-500";
}

function AuditPage() {
  const initial = Route.useLoaderData();
  const router = useRouter();
  const getFn = useServerFn(getAudit);
  const subFn = useServerFn(subscribe);
  const [audit, setAudit] = useState(initial);
  const [email, setEmail] = useState("");
  const [shareUrl, setShareUrl] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") setShareUrl(window.location.href);
  }, []);

  useEffect(() => {
    if (audit.status !== "pending") return;
    const t = setInterval(async () => {
      try {
        const next = await getFn({ data: { id: audit.id } });
        setAudit(next);
        if (next.status !== "pending") {
          clearInterval(t);
          router.invalidate();
        }
      } catch {
        /* keep polling */
      }
    }, 1500);
    return () => clearInterval(t);
  }, [audit.id, audit.status, getFn, router]);

  const dims = (audit.results_json ?? {}) as any;
  const d1 = dims.d1, d2 = dims.d2, d3 = dims.d3, d4 = dims.d4, d5 = dims.d5;

  const dimList = useMemo(
    () => [
      { key: "d1", title: "Description Coverage & Quality", data: d1 },
      { key: "d2", title: "Example Coverage", data: d2 },
      { key: "d3", title: "Naming Consistency", data: d3 },
      { key: "d4", title: "Auth Clarity", data: d4 },
      { key: "d5", title: "Error Model", data: d5 },
    ],
    [d1, d2, d3, d4, d5],
  );

  const copy = async () => {
    await navigator.clipboard.writeText(shareUrl);
    toast.success("Link copied");
  };

  const submitEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    const r = await subFn({ data: { email, source: "audit-page" } });
    if (r.ok) {
      toast.success("Subscribed.");
      setEmail("");
    } else toast.error(r.error ?? "Failed.");
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link to="/" className="font-mono text-sm font-semibold tracking-tight">
            A[P]Iaudit
          </Link>
          <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">
            Run another audit
          </Link>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl grid-cols-1 gap-10 px-6 py-12 lg:grid-cols-[1fr_280px]">
        <div>
          <div className="flex items-baseline justify-between gap-6">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">{audit.spec_title}</h1>
              <p className="mt-1 font-mono text-xs text-muted-foreground">
                v{audit.spec_version} · {audit.operation_count} operations
                {dims.sampled_count ? ` · sampled ${dims.sampled_count} of ${dims.total_count}` : ""}
              </p>
            </div>
            <div className="text-right">
              <div className={`text-5xl font-semibold tabular-nums ${scoreColor(audit.overall_score)}`}>
                {audit.status === "pending" ? "…" : audit.overall_score ?? "—"}
              </div>
              <div className="text-xs text-muted-foreground">/ 100</div>
            </div>
          </div>

          {audit.status === "failed" && (
            <Alert variant="destructive" className="mt-6">
              <AlertTitle>Audit failed</AlertTitle>
              <AlertDescription>{audit.error_message ?? "Unknown error."}</AlertDescription>
            </Alert>
          )}

          {dims.llm_enabled === false && audit.status === "complete" && (
            <Alert className="mt-6">
              <AlertTitle>Heuristic mode</AlertTitle>
              <AlertDescription>
                LLM grading is off (no <code className="font-mono">ANTHROPIC_API_KEY</code> configured).
                Scores are computed from structural heuristics only.
              </AlertDescription>
            </Alert>
          )}

          <div className="mt-8 grid gap-4">
            {dimList.map((d, i) => (
              <Card key={d.key} className="p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="font-mono text-xs text-muted-foreground">D{i + 1}</div>
                    <h2 className="font-semibold">{d.title}</h2>
                  </div>
                  <div className="text-right tabular-nums">
                    {d.data ? (
                      <>
                        <span className="text-2xl font-semibold">{d.data.score}</span>
                        <span className="text-sm text-muted-foreground">/3</span>
                      </>
                    ) : (
                      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                    )}
                  </div>
                </div>

                {d.data && (
                  <>
                    <p className="mt-3 text-sm text-muted-foreground">{d.data.rationale}</p>
                    <Alert className="mt-4">
                      <AlertTitle>Top fix</AlertTitle>
                      <AlertDescription>{d.data.top_fix}</AlertDescription>
                    </Alert>
                    <Accordion type="single" collapsible className="mt-2">
                      <AccordionItem value="drill">
                        <AccordionTrigger className="text-sm">Drill-down</AccordionTrigger>
                        <AccordionContent>
                          <DrillDown dimKey={d.key} data={d.data} />
                        </AccordionContent>
                      </AccordionItem>
                    </Accordion>
                  </>
                )}
              </Card>
            ))}
          </div>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-12 lg:self-start">
          <Card className="p-5">
            <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Share
            </div>
            <div className="mt-3 flex flex-col gap-2">
              <Input value={shareUrl} readOnly className="font-mono text-xs" />
              <Button variant="outline" size="sm" onClick={copy}>
                Copy link
              </Button>
            </div>
          </Card>

          <Card className="p-5">
            <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              New dimensions
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              Get an email when the next dimensions ship.
            </p>
            <form onSubmit={submitEmail} className="mt-3 space-y-2">
              <Input
                type="email"
                required
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Button type="submit" size="sm" className="w-full">
                Subscribe
              </Button>
            </form>
          </Card>
        </aside>
      </main>
      <SiteFooter />
    </div>
  );
}

function DrillDown({ dimKey, data }: { dimKey: string; data: any }) {
  if (dimKey === "d1") {
    return (
      <div className="space-y-2 text-sm">
        <div className="text-muted-foreground">
          Coverage: {data.coverage_pct}% · Quality avg: {Number(data.quality_avg).toFixed(1)}/3
        </div>
        <ul className="divide-y">
          {(data.examples ?? []).map((ex: any, i: number) => (
            <li key={i} className="flex items-start justify-between gap-3 py-2">
              <code className="font-mono text-xs">{ex.operation}</code>
              <span className="text-xs text-muted-foreground">
                {ex.grade}/3 — {ex.comment}
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (dimKey === "d2") {
    return (
      <div className="space-y-2 text-sm">
        <div className="text-muted-foreground">
          Requests: {data.request_coverage_pct}% · Responses: {data.response_coverage_pct}% · Params:{" "}
          {data.param_coverage_pct}%
        </div>
        <ul className="list-disc pl-5 text-xs text-muted-foreground">
          {(data.missing_examples ?? []).map((m: string, i: number) => (
            <li key={i} className="font-mono">
              {m}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (dimKey === "d4") {
    return (
      <div className="space-y-2 text-sm">
        <div className="text-muted-foreground">
          Schemes documented: {String(data.schemes_documented)} · Per-op coverage: {data.per_op_coverage_pct ?? 0}%
        </div>
        <ul className="list-disc pl-5 text-xs text-muted-foreground">
          {(data.gaps ?? []).map((g: string, i: number) => <li key={i}>{g}</li>)}
        </ul>
      </div>
    );
  }
  if (dimKey === "d5") {
    return (
      <div className="space-y-2 text-sm">
        <div className="text-muted-foreground">
          Error coverage: {data.error_coverage_pct ?? 0}% · problem+json: {String(data.problem_json)}
        </div>
        <ul className="list-disc pl-5 text-xs text-muted-foreground">
          {(data.gaps ?? []).map((g: string, i: number) => <li key={i} className="font-mono">{g}</li>)}
        </ul>
      </div>
    );
  }
  return (
    <div className="space-y-2 text-sm">
      <div className="text-muted-foreground">
        Case style: {data.case_style} · Verb-noun: {data.verb_noun_grade}/3 · Plural:{" "}
        {data.plural_grade}/3 · Params: {data.param_grade}/3
      </div>
      <ul className="list-disc pl-5 text-xs text-muted-foreground">
        {(data.violations ?? []).map((v: string, i: number) => (
          <li key={i} className="font-mono">
            {v}
          </li>
        ))}
      </ul>
    </div>
  );
}
