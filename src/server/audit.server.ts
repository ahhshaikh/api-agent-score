import yaml from "js-yaml";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type ParsedSpec = {
  spec: any;
  hash: string;
  title: string;
  version: string;
  operationCount: number;
  describedCount: number;
};

const HTTP_METHODS = ["get", "post", "put", "patch", "delete", "options", "head", "trace"];

async function sha256(text: string): Promise<string> {
  const buf = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function fetchAndParseSpec(input: { url?: string; body?: string }): Promise<ParsedSpec> {
  let raw: string;
  if (input.url) {
    if (!/^https?:\/\//i.test(input.url)) throw new Error("URL must start with http(s)://");
    const res = await fetch(input.url, { headers: { Accept: "application/json, text/yaml, */*" } });
    if (!res.ok) throw new Error(`Couldn't fetch that spec (HTTP ${res.status}). Is it public?`);
    raw = await res.text();
  } else if (input.body) {
    raw = input.body;
  } else {
    throw new Error("Provide a URL or paste a spec.");
  }

  if (raw.length > 25 * 1024 * 1024) throw new Error("Spec is over 25MB. v1 caps at 25MB.");

  let spec: any;
  try {
    spec = JSON.parse(raw);
  } catch {
    try {
      spec = yaml.load(raw);
    } catch (e: any) {
      throw new Error(`Couldn't parse spec as JSON or YAML: ${e.message}`);
    }
  }

  if (!spec || typeof spec !== "object") throw new Error("Spec is empty or invalid.");
  if (spec.swagger === "2.0") throw new Error("We only support OpenAPI 3.0+ today. v2 (Swagger 2.0) coming.");
  if (typeof spec.openapi !== "string" || !spec.openapi.startsWith("3.")) {
    throw new Error("Doesn't look like an OpenAPI 3.0+ spec.");
  }

  const ops = collectOperations(spec);
  if (ops.length > 5000) {
    throw new Error("This spec has over 5000 operations. v1 caps at 5000 — get in touch and I'll add it manually.");
  }

  const describedCount = ops.filter((o) => (o.summary && o.summary.trim()) || (o.description && o.description.trim())).length;
  const canonical = JSON.stringify(spec);
  const hash = await sha256(canonical);

  return {
    spec,
    hash,
    title: spec.info?.title ?? "Untitled API",
    version: spec.info?.version ?? "—",
    operationCount: ops.length,
    describedCount,
  };
}

export type FlatOp = {
  path: string;
  method: string;
  operationId?: string;
  summary?: string;
  description?: string;
  parameters?: any[];
  requestBody?: any;
  responses?: any;
};

export function collectOperations(spec: any): FlatOp[] {
  const out: FlatOp[] = [];
  const paths = spec.paths ?? {};
  for (const path of Object.keys(paths)) {
    const item = paths[path];
    if (!item) continue;
    for (const method of HTTP_METHODS) {
      const op = item[method];
      if (!op) continue;
      out.push({
        path,
        method: method.toUpperCase(),
        operationId: op.operationId,
        summary: op.summary,
        description: op.description,
        parameters: [...(item.parameters ?? []), ...(op.parameters ?? [])],
        requestBody: op.requestBody,
        responses: op.responses,
      });
    }
  }
  return out;
}

export function sampleOperations(ops: FlatOp[], n = 30): FlatOp[] {
  const sorted = [...ops].sort((a, b) => (a.path + a.method).localeCompare(b.path + b.method));
  if (sorted.length <= n) return sorted;
  const step = sorted.length / n;
  const out: FlatOp[] = [];
  for (let i = 0; i < n; i++) out.push(sorted[Math.floor(i * step)]);
  return out;
}

// ---------- LLM scoring (stubbed for v1; real prompts wired in follow-up) ----------

type DimResult = {
  score: number;
  rationale: string;
  top_fix: string;
  [k: string]: any;
};

const LOVABLE_AI_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const LOVABLE_MODEL = "google/gemini-2.5-pro";

async function callLovableAI(args: {
  system: string;
  user: string;
  toolName: string;
  toolDescription: string;
  parameters: Record<string, any>;
}): Promise<any> {
  const key = process.env.LOVABLE_API_KEY;
  if (!key) throw new Error("LOVABLE_API_KEY missing");

  const res = await fetch(LOVABLE_AI_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: LOVABLE_MODEL,
      messages: [
        { role: "system", content: args.system },
        { role: "user", content: args.user },
      ],
      tools: [
        {
          type: "function",
          function: {
            name: args.toolName,
            description: args.toolDescription,
            parameters: args.parameters,
          },
        },
      ],
      tool_choice: { type: "function", function: { name: args.toolName } },
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`AI gateway ${res.status}: ${text.slice(0, 300)}`);
  }
  const json = await res.json();
  const call = json?.choices?.[0]?.message?.tool_calls?.[0];
  const argsStr = call?.function?.arguments;
  if (!argsStr) throw new Error("AI gateway returned no tool call");
  return JSON.parse(argsStr);
}

function opSnippets(sampled: FlatOp[], max = 20): string {
  return sampled.slice(0, max).map((o) => {
    return JSON.stringify({
      op: `${o.method} ${o.path}`,
      operationId: o.operationId,
      summary: o.summary,
      description: o.description?.slice(0, 400),
      hasRequestExample: hasExample(o.requestBody),
      hasResponseExample: o.responses
        ? Object.values(o.responses).some((r) => hasExample(r))
        : false,
      params: (o.parameters ?? []).slice(0, 6).map((p: any) => ({
        name: p.name,
        in: p.in,
        description: p.description?.slice(0, 120),
        hasExample: p.example !== undefined || !!p.examples,
      })),
    });
  }).join("\n");
}

async function gradeD1(parsed: ParsedSpec, sampled: FlatOp[]): Promise<DimResult> {
  const result = await callLovableAI({
    system: "You audit OpenAPI specs for AI-agent readiness. Be terse, specific, and grounded in the provided operations. Score 0-3 (0=poor, 3=excellent).",
    user: `Dimension D1: Description quality.\nAPI: ${parsed.title} v${parsed.version}\nTotal ops: ${parsed.operationCount}, with summary/description: ${parsed.describedCount}.\n\nSample operations:\n${opSnippets(sampled)}\n\nGrade overall description quality and the single highest-impact fix.`,
    toolName: "report_d1",
    toolDescription: "Report description-quality scoring",
    parameters: {
      type: "object",
      properties: {
        score: { type: "integer", minimum: 0, maximum: 3 },
        coverage_pct: { type: "integer" },
        quality_avg: { type: "number" },
        rationale: { type: "string" },
        examples: {
          type: "array",
          items: {
            type: "object",
            properties: {
              operation: { type: "string" },
              grade: { type: "integer" },
              comment: { type: "string" },
            },
            required: ["operation", "grade", "comment"],
          },
        },
        top_fix: { type: "string" },
      },
      required: ["score", "coverage_pct", "rationale", "top_fix", "examples"],
    },
  });
  return result;
}

async function gradeD2(parsed: ParsedSpec, sampled: FlatOp[]): Promise<DimResult> {
  const result = await callLovableAI({
    system: "You audit OpenAPI specs for AI-agent readiness. Be terse, specific, and grounded in the provided operations. Score 0-3.",
    user: `Dimension D2: Examples (request bodies, responses, parameters).\nAPI: ${parsed.title}\n\nSample operations:\n${opSnippets(sampled)}\n\nJudge whether examples are present and useful for an LLM agent.`,
    toolName: "report_d2",
    toolDescription: "Report examples scoring",
    parameters: {
      type: "object",
      properties: {
        score: { type: "integer", minimum: 0, maximum: 3 },
        request_coverage_pct: { type: "integer" },
        response_coverage_pct: { type: "integer" },
        param_coverage_pct: { type: "integer" },
        rationale: { type: "string" },
        missing_examples: { type: "array", items: { type: "string" } },
        top_fix: { type: "string" },
      },
      required: ["score", "rationale", "top_fix", "missing_examples"],
    },
  });
  return result;
}

async function gradeD3(parsed: ParsedSpec, sampled: FlatOp[]): Promise<DimResult> {
  const result = await callLovableAI({
    system: "You audit OpenAPI specs for AI-agent readiness. Score 0-3.",
    user: `Dimension D3: Naming consistency (case style, verb-vs-noun paths, plural collections, parameter consistency).\nAPI: ${parsed.title}\n\nSample operations:\n${opSnippets(sampled)}`,
    toolName: "report_d3",
    toolDescription: "Report naming scoring",
    parameters: {
      type: "object",
      properties: {
        score: { type: "integer", minimum: 0, maximum: 3 },
        case_style: { type: "string" },
        case_style_grade: { type: "integer" },
        verb_noun_grade: { type: "integer" },
        plural_grade: { type: "integer" },
        param_grade: { type: "integer" },
        rationale: { type: "string" },
        violations: { type: "array", items: { type: "string" } },
        top_fix: { type: "string" },
      },
      required: ["score", "rationale", "top_fix", "violations"],
    },
  });
  return result;
}

function stubDimension(name: string, parsed: ParsedSpec, sampled: FlatOp[]): DimResult {
  // Deterministic, useful stub so UI is testable end-to-end before ANTHROPIC_API_KEY is added.
  if (name === "d1") {
    const cov = parsed.operationCount === 0 ? 0 : parsed.describedCount / parsed.operationCount;
    const score = cov > 0.85 ? 3 : cov > 0.6 ? 2 : cov > 0.3 ? 1 : 0;
    return {
      score,
      coverage_pct: Math.round(cov * 100),
      quality_avg: score,
      rationale: `Coverage stub: ${parsed.describedCount}/${parsed.operationCount} operations have a summary or description. Quality grading requires the LLM (add ANTHROPIC_API_KEY to enable).`,
      examples: sampled.slice(0, 5).map((o) => ({
        operation: `${o.method} ${o.path}`,
        grade: (o.description?.length ?? 0) > 60 ? 2 : (o.summary?.length ?? 0) > 0 ? 1 : 0,
        comment: o.description ? "Has description." : o.summary ? "Summary only." : "No description.",
      })),
      top_fix: parsed.describedCount < parsed.operationCount
        ? `Add a description to the ${parsed.operationCount - parsed.describedCount} operation(s) currently missing one.`
        : "Audit description quality — replace one-line summaries with what the operation does, when to call it, and common errors.",
    };
  }
  if (name === "d2") {
    let req = 0, res = 0, par = 0, reqT = 0, resT = 0, parT = 0;
    for (const o of sampled) {
      if (o.requestBody) {
        reqT++;
        if (hasExample(o.requestBody)) req++;
      }
      const ok = o.responses && Object.keys(o.responses).find((k) => k.startsWith("2"));
      if (ok) {
        resT++;
        if (hasExample(o.responses[ok])) res++;
      }
      for (const p of o.parameters ?? []) {
        if (p.schema?.type === "object" || p.schema?.enum) {
          parT++;
          if (p.example !== undefined || p.examples) par++;
        }
      }
    }
    const pct = (a: number, b: number) => (b === 0 ? 100 : Math.round((a / b) * 100));
    const reqPct = pct(req, reqT);
    const resPct = pct(res, resT);
    const parPct = pct(par, parT);
    const avg = (reqPct + resPct + parPct) / 3;
    const score = avg > 80 ? 3 : avg > 50 ? 2 : avg > 25 ? 1 : 0;
    return {
      score,
      request_coverage_pct: reqPct,
      response_coverage_pct: resPct,
      param_coverage_pct: parPct,
      rationale: `Heuristic stub. Add an ANTHROPIC_API_KEY for the full LLM-graded analysis.`,
      missing_examples: sampled.filter((o) => o.requestBody && !hasExample(o.requestBody)).slice(0, 5).map(
        (o) => `${o.method} ${o.path} — request body example missing`,
      ),
      top_fix: reqPct < 50
        ? "Add request body examples to your most-used POST/PATCH operations."
        : "Add 2xx response examples so agents know what success looks like.",
    };
  }
  // d3 — naming
  let camel = 0, snake = 0, kebab = 0;
  let verbInPath = 0;
  const samples: string[] = [];
  for (const o of sampled) {
    for (const seg of o.path.split("/").filter((s) => s && !s.startsWith("{"))) {
      if (/[A-Z]/.test(seg) && /[a-z]/.test(seg)) camel++;
      if (seg.includes("_")) snake++;
      if (seg.includes("-")) kebab++;
      if (/^(get|create|update|delete|fetch|list)[A-Z]/.test(seg)) {
        verbInPath++;
        samples.push(`${o.method} ${o.path} — verb in path`);
      }
    }
  }
  const total = camel + snake + kebab || 1;
  const dominant = Math.max(camel, snake, kebab);
  const caseGrade = dominant / total > 0.9 ? 3 : dominant / total > 0.7 ? 2 : 1;
  const verbGrade = verbInPath === 0 ? 3 : verbInPath < 3 ? 2 : verbInPath < 6 ? 1 : 0;
  const score = Math.round((caseGrade + verbGrade + 2 + 2) / 4);
  const caseStyle = camel >= snake && camel >= kebab ? "camelCase" : snake >= kebab ? "snake_case" : "kebab-case";
  return {
    score,
    case_style: total > 1 ? caseStyle : "unknown",
    case_style_grade: caseGrade,
    verb_noun_grade: verbGrade,
    plural_grade: 2,
    param_grade: 2,
    rationale: `Heuristic stub. Add an ANTHROPIC_API_KEY for full LLM analysis of plurals and parameter consistency.`,
    violations: samples.slice(0, 5),
    top_fix: verbInPath > 0
      ? "Move verbs out of paths — use GET /users instead of GET /getUsers."
      : "Standardize parameter names (e.g., always limit/offset, never mixed with pageSize).",
  };
}

function hasExample(node: any): boolean {
  if (!node || typeof node !== "object") return false;
  if (node.example !== undefined || node.examples) return true;
  if (node.content && typeof node.content === "object") {
    for (const k of Object.keys(node.content)) {
      const m = node.content[k];
      if (m?.example !== undefined || m?.examples) return true;
      if (m?.schema && hasExample(m.schema)) return true;
    }
  }
  if (node.schema && hasExample(node.schema)) return true;
  return false;
}

export async function scoreSpecAndPersist(parsed: ParsedSpec, auditId: string) {
  const ops = collectOperations(parsed.spec);
  const sampled = sampleOperations(ops, 30);
  const useLLM = !!process.env.LOVABLE_API_KEY;

  try {
    const [d1, d2, d3] = await Promise.all([
      useLLM
        ? gradeD1(parsed, sampled).catch((e) => {
            console.error("D1 LLM failed:", e);
            return stubDimension("d1", parsed, sampled);
          })
        : Promise.resolve(stubDimension("d1", parsed, sampled)),
      useLLM
        ? gradeD2(parsed, sampled).catch((e) => {
            console.error("D2 LLM failed:", e);
            return stubDimension("d2", parsed, sampled);
          })
        : Promise.resolve(stubDimension("d2", parsed, sampled)),
      useLLM
        ? gradeD3(parsed, sampled).catch((e) => {
            console.error("D3 LLM failed:", e);
            return stubDimension("d3", parsed, sampled);
          })
        : Promise.resolve(stubDimension("d3", parsed, sampled)),
    ]);

    const overall = Math.round(((d1.score + d2.score + d3.score) / 9) * 100);
    await supabaseAdmin
      .from("audits")
      .update({
        results_json: { d1, d2, d3, sampled_count: sampled.length, total_count: ops.length, llm_enabled: useLLM },
        overall_score: overall,
        status: "complete",
      })
      .eq("id", auditId);
  } catch (e: any) {
    await supabaseAdmin
      .from("audits")
      .update({ status: "failed", error_message: e?.message ?? "Unknown error" })
      .eq("id", auditId);
  }
}