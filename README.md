# A[P]Iaudit

A[P]Iaudit scores an OpenAPI 3.x spec on how ready it is for AI coding agents. Paste a spec URL, paste the JSON or YAML, or upload a file, and it returns a score from 0 to 100 with a rationale and one suggested fix for each of five dimensions. It is free and needs no signup.

Live: https://api-audit.ahshaikh.com/

Made by [Abdul Hannan Shaikh](https://ahshaikh.com/api-agent-readiness/). The thinking behind the rubric is in his essay [What Makes an API AI-Agent-Ready in 2026](https://soch.ahshaikh.com/blog/api-readiness-for-ai-agents/).

## What it scores

| | Dimension | What is checked |
|---|---|---|
| D1 | Description coverage and quality | How many operations have a `summary` or `description`, and how useful they are to an agent writing integration code |
| D2 | Example coverage | Examples on request bodies, 2xx responses and complex parameters |
| D3 | Naming consistency | Case style in paths, verbs in paths, plural collection names, parameter naming |
| D4 | Auth clarity | Whether security schemes are declared and described, and how operations reference them |
| D5 | Error model | Whether operations document 4xx and 5xx responses, and whether errors share one schema such as `application/problem+json` |

The [roadmap](https://api-audit.ahshaikh.com/roadmap) lists the dimensions that are not scored yet: pagination and filter uniformity, idempotency signals, discoverability artifacts (llms.txt, an MCP server), hallucination-prone fields, and one still to be chosen.

## How scoring works

This section describes what the code in `src/server/audit.server.ts` and `src/lib/audit.functions.ts` does.

**Input.** A spec URL (fetched server-side), or pasted JSON or YAML. An uploaded file is read in the browser and sent as pasted text. The spec must be OpenAPI 3.x; Swagger 2.0 is rejected. Limits are 25 MB and 5,000 operations.

**Sampling.** All operations under `paths` are collected (path-level parameters are merged into each operation). They are sorted by path and method, and if there are more than 30, 30 are picked at even intervals.

**Grading.** Each dimension gets a score from 0 to 3. There are two modes:

- *Model grading*, used when `LOVABLE_API_KEY` is set. Each dimension is a separate call to `google/gemini-2.5-pro` through the Lovable AI gateway, with a forced function call so the answer comes back in a fixed JSON shape (score, rationale, top fix and per-dimension details). The prompts include up to 20 of the sampled operations: summary, description (first 400 characters), whether request and response examples exist, and the first six parameters. D1's prompt also gets the total and described operation counts, D4's gets `components.securitySchemes` and the top-level `security`, and D5's gets each operation's response codes and error descriptions. The five calls run in parallel.
- *Heuristic grading*, used when `LOVABLE_API_KEY` is not set, and for any single dimension whose model call fails:
  - D1: share of all operations with a summary or description. Above 85% scores 3, above 60% scores 2, above 30% scores 1.
  - D2: over the sampled operations, the share of request bodies with examples, of first 2xx responses with examples, and of object or enum parameters with examples (a category with nothing to check counts as 100%). Their average above 80 scores 3, above 50 scores 2, above 25 scores 1.
  - D3: path segments are checked for a dominant case style (camelCase, snake_case or kebab-case) and for verbs such as `getUsers`. Plural and parameter naming are fixed at 2 in this mode. The score is the rounded average of the four sub-grades.
  - D4: 0 with no security schemes; 3 if every scheme has a description and more than half the sampled operations declare their own `security`; 2 if at least one scheme has a description; otherwise 1.
  - D5: share of sampled operations that document at least one 4xx or 5xx response. Above 85% scores 3, above 50% scores 2, above 20% scores 1. It also reports whether any response uses `problem+json`.

**Overall score.** The five dimension scores are added, divided by 15, multiplied by 100 and rounded. All five count equally.

**Results.** Starting an audit stores a `pending` row in the Supabase `audits` table (spec URL, a SHA-256 hash of the parsed spec, title, version and operation count) and returns its id. Scoring runs in the background. The result page at `/audit/{id}` polls every 1.5 seconds until the row is `complete` or `failed`, and its URL can be shared. The form on the result page stores an email address in the `subscribers` table for news about new dimensions.

**Known limits.**

- Operation-level `security` is not copied into the sampled operations, so neither the D4 prompt nor the D4 heuristic sees it. In heuristic mode D4 cannot reach 3.
- The "Heuristic mode" notice on the result page names `ANTHROPIC_API_KEY`, but the variable the code reads is `LOVABLE_API_KEY`.

## Run it locally

Needs Node.js 20.19 or later. The repo has a `bun.lock`, so [Bun](https://bun.sh) is the closest match; npm also works.

```sh
bun install
bun run dev        # http://localhost:8080
```

To run the production build, which targets Cloudflare Workers, use Wrangler rather than `vite preview`:

```sh
bun run build
npx wrangler dev -c dist/server/wrangler.json   # http://localhost:8787
```

`bun run lint` runs ESLint.

The committed `.env` holds the hosted project's Supabase URL and publishable keys, which are public. That is enough to render the pages. Running an audit also needs server-side values that are not in the repo. To run audits locally against your own database:

1. Create a Supabase project and apply the SQL in `supabase/migrations/`.
2. Create `.env.local` (ignored by git, and it overrides `.env`) with:
   ```sh
   SUPABASE_URL=https://<your-project>.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=<your service role key>
   # Optional. Without it, every dimension uses heuristic grading.
   LOVABLE_API_KEY=<key>
   ```
3. Restart `bun run dev`.

The service role key bypasses row-level security, so keep it server-side and out of git.

## Stack and deployment

TypeScript, React 19, TanStack Start and Router, Tailwind CSS, shadcn/ui components and Supabase. The build targets Cloudflare Workers. The live site is built and hosted by Lovable from this repository's `main` branch: changes merged to `main` sync into the Lovable project and go live when the project is published from Lovable.

## Author

A[P]Iaudit is made by Abdul Hannan Shaikh.

- [ahshaikh.com](https://ahshaikh.com/), and his [API agent readiness review](https://ahshaikh.com/api-agent-readiness/), which uses the same rubric
- [Soch](https://soch.ahshaikh.com/), his essays on agent readiness, llms.txt and MCP
- [me.ahshaikh.com](https://me.ahshaikh.com/), his CV

If a score looks wrong for a spec you know well, open an issue with the spec and the dimension, or write to hello@ahshaikh.com.
