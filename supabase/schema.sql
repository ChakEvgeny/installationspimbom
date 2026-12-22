-- Run once in Supabase → SQL Editor. Safe to re-run.

-- Quote requests from the form
create table if not exists public.leads (
  id uuid primary key,
  created_at timestamptz not null default now(),
  name text not null,
  contact_method text,
  contact text not null,
  lang text,             -- site language the visitor used
  preferred_lang text,   -- language they want to be contacted in
  trades text[] not null default '{}',    -- plumbing / electrics / other
  services text[] not null default '{}',  -- ticked jobs, e.g. plumbing:tap, electrics:other
  region text,
  location text,
  timing text,
  details text,
  photos text[] not null default '{}',  -- paths in the lead-photos bucket
  page text,
  referrer text,
  utm jsonb not null default '{}',
  status text not null default 'new'    -- new / contacted / quoted / won / lost
);
create index if not exists leads_created_idx on public.leads (created_at desc);
-- Hash of the same browser cookie the chat uses, to link a lead with the visitor's chat
alter table public.leads add column if not exists visitor_hash text;
create index if not exists leads_visitor_idx on public.leads (visitor_hash);

-- Website chat: one thread per visitor (identified by a random cookie, stored only as a hash)
create table if not exists public.chat_threads (
  id uuid primary key default gen_random_uuid(),
  guest_hash text not null unique,
  contact text,
  lang text,
  first_page text,
  source text,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id bigint generated always as identity primary key,
  thread_id uuid not null references public.chat_threads(id) on delete cascade,
  author text not null check (author in ('user', 'team')),
  body text not null,
  page text,
  tg_messages text[] not null default '{}',  -- "chatId:messageId" of Telegram notices, to match replies
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_thread_idx on public.chat_messages (thread_id, id);
create index if not exists chat_messages_tg_idx on public.chat_messages using gin (tg_messages);

-- Only the server (service role) may touch these tables; the public anon key gets nothing.
alter table public.leads enable row level security;
alter table public.chat_threads enable row level security;
alter table public.chat_messages enable row level security;
revoke all on public.leads, public.chat_threads, public.chat_messages from anon, authenticated;
grant all on public.leads, public.chat_threads, public.chat_messages to service_role;

-- Private bucket for site photos attached to requests
insert into storage.buckets (id, name, public)
values ('lead-photos', 'lead-photos', false)
on conflict (id) do nothing;

-- Partner applications (operators / contractors who want to work with us)
create table if not exists public.partners (
  id uuid primary key,
  created_at timestamptz not null default now(),
  name text not null,
  kind text,
  trades text[] not null default '{}',
  certs text,            -- certificates and licences the partner named
  experience text,
  skills text,
  questions text,
  docs text[] not null default '{}',
  regions text[] not null default '{}',
  languages text[] not null default '{}',
  contact_method text,
  contact text not null,
  lang text,
  page text,
  visitor_hash text,
  status text not null default 'new'
);
alter table public.partners enable row level security;
revoke all on public.partners from anon, authenticated;
grant all on public.partners to service_role;

-- Anti-spam: salted hash of the sender's IP (never the IP itself), used for per-hour limits
alter table public.leads add column if not exists ip_hash text;
alter table public.partners add column if not exists ip_hash text;
alter table public.chat_threads add column if not exists ip_hash text;
create index if not exists leads_ip_idx on public.leads (ip_hash, created_at);
create index if not exists partners_ip_idx on public.partners (ip_hash, created_at);
create index if not exists chat_threads_ip_idx on public.chat_threads (ip_hash, created_at);

-- E-mail replies find their chat by the 6-letter tag in the subject, e.g. [#d8bbfe].
alter table chat_threads add column if not exists short_id text generated always as (left(id::text, 6)) stored;
create index if not exists chat_threads_short_id_idx on chat_threads (short_id);

-- Team group with topics: one topic per site chat, plus fixed topics for requests.
alter table chat_threads add column if not exists tg_topic_id bigint;
create index if not exists chat_threads_tg_topic_idx on chat_threads (tg_topic_id);
create table if not exists tg_topics (key text primary key, topic_id bigint not null);
alter table tg_topics enable row level security;

-- AI auto-reply bot
alter table chat_messages add column if not exists by_bot boolean not null default false;
alter table chat_threads add column if not exists bot_muted_until timestamptz;
alter table chat_threads add column if not exists handoff_at timestamptz;
create table if not exists bot_state (key text primary key, value text);
alter table bot_state enable row level security;
-- Every-minute tick (Supabase: pg_cron + pg_net)
-- create extension if not exists pg_cron; create extension if not exists pg_net;
-- select cron.schedule('pimbom-instalacoes-tick', '* * * * *', $$ select net.http_post('https://installations.pimbom.com/api/bot/tick', '{}'::jsonb) $$);
grant all on public.bot_state, public.tg_topics to service_role;
revoke all on public.bot_state, public.tg_topics from anon, authenticated;

-- Form leads: confirmation e-mail, "Беру" button, reminders
alter table public.leads add column if not exists short_id text generated always as (left(id::text, 6)) stored;
create index if not exists leads_short_idx on public.leads (short_id);
alter table public.leads add column if not exists handled_at timestamptz;
alter table public.leads add column if not exists handled_by text;
alter table public.leads add column if not exists reminded_at timestamptz;
alter table public.leads add column if not exists confirm_sent_at timestamptz;
alter table public.leads add column if not exists tg_chat text;
alter table public.leads add column if not exists tg_msg_id bigint;
alter table public.leads add column if not exists tg_topic_id bigint;

-- Partner terms filled in after a conversation with the partner
alter table public.partners add column if not exists rate_half_day numeric;
alter table public.partners add column if not exists rate_day numeric;
alter table public.partners add column if not exists transport_cost text;
alter table public.partners add column if not exists base_location text;
alter table public.partners add column if not exists radius_km int;
alter table public.partners add column if not exists notice text;
alter table public.partners add column if not exists notes text;
alter table public.partners add column if not exists updated_at timestamptz;
