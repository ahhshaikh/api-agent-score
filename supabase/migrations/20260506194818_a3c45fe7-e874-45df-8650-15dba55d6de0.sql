
create table public.audits (
  id uuid primary key default gen_random_uuid(),
  spec_url text,
  spec_hash text not null,
  spec_title text,
  spec_version text,
  operation_count int,
  overall_score int,
  results_json jsonb not null default '{}'::jsonb,
  status text not null default 'pending',
  error_message text,
  created_at timestamptz not null default now()
);
create index audits_spec_hash_idx on public.audits(spec_hash);

alter table public.audits enable row level security;

create policy "Audits are publicly readable"
  on public.audits for select
  using (true);

create policy "Anyone can create audits"
  on public.audits for insert
  with check (true);

create policy "Anyone can update audits"
  on public.audits for update
  using (true) with check (true);

create table public.subscribers (
  email text primary key,
  source text,
  created_at timestamptz not null default now()
);

alter table public.subscribers enable row level security;

create policy "Anyone can subscribe"
  on public.subscribers for insert
  with check (true);
