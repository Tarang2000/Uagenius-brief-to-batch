-- UAgenius brief-to-batch prototype schema. Paste into Supabase SQL editor and run once.
create extension if not exists pgcrypto;

create table if not exists clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  agency text,
  brand jsonb not null default '{}',
  memory jsonb not null default '{"approved":[],"rejected":[],"playbooks":[]}',
  share_learnings boolean not null default false,
  created_at timestamptz default now()
);

create table if not exists plans (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references clients(id) on delete cascade,
  parent_id uuid references plans(id),
  brief text not null,
  plan jsonb,
  critic jsonb,
  status text not null default 'draft', -- draft | approved
  est_cost numeric default 0,
  budget_cap numeric default 15,
  created_at timestamptz default now(),
  approved_at timestamptz
);

create table if not exists scenes (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid references plans(id) on delete cascade,
  key text not null,            -- e.g. hook:h1:15 or body:c1:30:2
  role text not null,           -- hook | body
  concept_id text,
  hook_id text,
  format text not null,         -- 15 | 30
  idx int default 0,
  duration int not null,
  visual text,
  motion text,
  model text,
  keyframe_url text,
  clip_url text,
  job_id text,
  polling_url text,
  status text not null default 'pending', -- pending | generating | done | fallback | failed
  attempts int not null default 0,
  checks jsonb default '[]',
  cost numeric default 0,
  error text,
  started_at timestamptz,
  finished_at timestamptz,
  unique (plan_id, key)
);

create table if not exists ads (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid references plans(id) on delete cascade,
  hook_id text not null,
  concept_id text not null,
  format text not null,
  scene_keys text[] not null,
  status text not null default 'pending', -- pending | rendering | ready | failed
  vo_text text,
  render_url text,
  qa jsonb,
  cost numeric default 0,
  render_ms int,
  approved boolean,
  note text,
  version int default 0,
  created_at timestamptz default now()
);

create table if not exists events (
  id bigserial primary key,
  plan_id uuid,
  kind text not null,
  model text,
  cost numeric default 0,
  ms int default 0,
  detail jsonb,
  created_at timestamptz default now()
);

create table if not exists results (
  id bigserial primary key,
  plan_id uuid references plans(id) on delete cascade,
  ad_id uuid,
  label text,
  impressions int,
  installs int,
  spend numeric,
  created_at timestamptz default now()
);

-- Public bucket for keyframes, clips and renders (demo only).
insert into storage.buckets (id, name, public) values ('media', 'media', true)
on conflict (id) do nothing;

-- Demo client: fictional agency and game.
insert into clients (name, agency, brand, share_learnings)
select 'Crumb & Co. Games', 'Pixel Growth Agency',
  '{"game":"Bubble Bakery","genre":"Casual merge puzzle","description":"Merge pastries to restore a seaside bakery. Bright pastel 3D art, cosy tone.","palette":{"primary":"#FF9F7A","secondary":"#7FD8BE","background":"#FFF4E0","text":"#5A3E36"},"font":"Rounded sans","tone":"Friendly, cosy, a little playful","dos":["Show satisfying merges","Bright pastel colours","Cosy seaside bakery setting"],"donts":["No violence","No fake fail-bait that never happens in the game","No real brands or celebrities"],"cta":"Play free","references":[]}'::jsonb,
  true
where not exists (select 1 from clients where name = 'Crumb & Co. Games');
