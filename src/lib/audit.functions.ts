import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { fetchAndParseSpec, scoreSpecAndPersist } from "@/server/audit.server";

const startSchema = z.object({
  url: z.string().trim().max(2048).optional(),
  body: z.string().max(25 * 1024 * 1024).optional(),
});

export const startAudit = createServerFn({ method: "POST" })
  .inputValidator((input) => startSchema.parse(input))
  .handler(async ({ data }) => {
    if (!data.url && !data.body) {
      return { error: "Provide a URL or paste a spec." } as const;
    }
    let parsed;
    try {
      parsed = await fetchAndParseSpec(data);
    } catch (e: any) {
      return { error: e?.message ?? "Failed to parse spec." } as const;
    }

    const { data: row, error } = await supabaseAdmin
      .from("audits")
      .insert({
        spec_url: data.url ?? null,
        spec_hash: parsed.hash,
        spec_title: parsed.title,
        spec_version: parsed.version,
        operation_count: parsed.operationCount,
        status: "pending",
      })
      .select("id")
      .single();

    if (error || !row) return { error: error?.message ?? "Failed to create audit." } as const;

    // Background scoring — use Cloudflare's waitUntil so the worker keeps the
    // promise alive after returning the response. Plain fire-and-forget gets
    // killed when the isolate exits.
    const job = scoreSpecAndPersist(parsed, row.id).catch((e) =>
      console.error("scoreSpecAndPersist", e),
    );
    try {
      // @ts-ignore - cloudflare:workers only exists in the Worker runtime
      const mod: any = await import(/* @vite-ignore */ "cloudflare:workers");
      mod.waitUntil(job);
    } catch {
      // Local/dev (non-Worker) — just let it run.
      void job;
    }

    return { id: row.id } as const;
  });

export const getAudit = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const { data: row, error } = await supabaseAdmin
      .from("audits")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Audit not found");
    return row;
  });

export const subscribe = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z.object({ email: z.string().email().max(320), source: z.string().max(64).optional() }).parse(input),
  )
  .handler(async ({ data }) => {
    const { error } = await supabaseAdmin.from("subscribers").upsert({
      email: data.email.toLowerCase(),
      source: data.source ?? "audit-page",
    });
    if (error) return { ok: false, error: error.message } as const;
    return { ok: true } as const;
  });