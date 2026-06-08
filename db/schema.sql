-- ============================================================================
-- SiteScore AI — Supabase / Postgres schema
-- Converted from the MongoDB (Mongoose) models.
--
-- Design notes:
--  * Primary key column is named "_id" (uuid) so existing frontend/controller
--    code that reads item._id keeps working unchanged.
--  * Column names are kept camelCase (quoted) to match the old Mongoose field
--    names — no frontend changes needed.
--  * Embedded sub-documents:
--      - team members / invites  -> their own tables (team_members, team_invites)
--      - chat messages           -> jsonb column
--      - scan nested metrics     -> jsonb columns
--      - "Mixed" fields          -> jsonb
--  * RLS is enabled on every table. The backend connects with the
--    service_role key, which bypasses RLS, so no policies are required.
--    This blocks the public anon key from touching the tables directly.
--
-- Run this whole file in: Supabase Dashboard -> SQL Editor -> New query.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- users
-- ----------------------------------------------------------------------------
create table if not exists public.users (
  "_id"                  uuid primary key default gen_random_uuid(),
  "name"                 text not null,
  "email"                text not null unique,
  "password"             text not null,
  "role"                 text not null default 'user' check ("role" in ('user', 'admin')),
  "teamId"               uuid,
  "subscriptionPlan"     text not null default 'Free' check ("subscriptionPlan" in ('Free', 'Pro', 'Business')),
  "periodStartsAt"       timestamptz not null default now(),
  "scansUsedThisPeriod"  integer not null default 0,
  "createdAt"            timestamptz not null default now(),
  "updatedAt"            timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- teams
-- ----------------------------------------------------------------------------
create table if not exists public.teams (
  "_id"        uuid primary key default gen_random_uuid(),
  "name"       text not null,
  "ownerId"    uuid not null references public.users("_id") on delete cascade,
  "createdAt"  timestamptz not null default now(),
  "updatedAt"  timestamptz not null default now()
);

-- users.teamId -> teams (added after teams exists; the reference is circular)
alter table public.users
  add constraint users_teamId_fkey
  foreign key ("teamId") references public.teams("_id") on delete set null;

-- ----------------------------------------------------------------------------
-- team_members  (was Team.members[] embedded array)
-- ----------------------------------------------------------------------------
create table if not exists public.team_members (
  "_id"       uuid primary key default gen_random_uuid(),
  "teamId"    uuid not null references public.teams("_id") on delete cascade,
  "userId"    uuid references public.users("_id") on delete cascade,
  "role"      text not null default 'member' check ("role" in ('admin', 'member')),
  "joinedAt"  timestamptz not null default now(),
  unique ("teamId", "userId")
);

-- ----------------------------------------------------------------------------
-- team_invites  (was Team.invites[] embedded array; expired after 7 days)
-- ----------------------------------------------------------------------------
create table if not exists public.team_invites (
  "_id"        uuid primary key default gen_random_uuid(),
  "teamId"     uuid not null references public.teams("_id") on delete cascade,
  "email"      text not null,
  "token"      text not null,
  "invitedBy"  uuid references public.users("_id") on delete set null,
  "createdAt"  timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- scans
-- ----------------------------------------------------------------------------
create table if not exists public.scans (
  "_id"                    uuid primary key default gen_random_uuid(),
  "url"                    text not null,
  "userId"                 uuid not null references public.users("_id") on delete cascade,
  "title"                  text not null default '',
  "description"            text not null default '',
  "performanceScore"       integer not null check ("performanceScore" between 0 and 100),
  "seoScore"               integer not null check ("seoScore" between 0 and 100),
  "securityScore"          integer not null check ("securityScore" between 0 and 100),
  "issues"                 text[] not null default '{}',
  "aiRecommendations"      text[] not null default '{}',
  "aiSummary"              text not null default '',
  "aiSuggestions"          text[] not null default '{}',
  "screenshotUrl"          text not null default '',
  "isBookmarked"           boolean not null default false,
  "schedule"               text not null default 'none' check ("schedule" in ('none', 'daily', 'weekly', 'monthly')),
  "nextScanDate"           timestamptz,
  -- Lighthouse / Core Web Vitals
  "lighthouseScore"        integer check ("lighthouseScore" between 0 and 100),
  "lighthouseDeviceType"   text check ("lighthouseDeviceType" in ('desktop', 'mobile')),
  "coreWebVitals"          jsonb not null default '{"lcp":null,"cls":null,"inp":null}'::jsonb,
  "lighthouseMetrics"      jsonb not null default '{"fcp":null,"tti":null,"speedIndex":null,"tbt":null}'::jsonb,
  "lighthouseDisplayValues" jsonb not null default '{"lcp":null,"cls":null,"inp":null,"fcp":null,"tti":null,"speedIndex":null,"tbt":null}'::jsonb,
  "lighthouseAuditedAt"    timestamptz,
  "createdAt"              timestamptz not null default now(),
  "updatedAt"              timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- chats  (Chat.messages[] -> jsonb)
-- ----------------------------------------------------------------------------
create table if not exists public.chats (
  "_id"        uuid primary key default gen_random_uuid(),
  "userId"     uuid not null references public.users("_id") on delete cascade,
  "scanId"     uuid references public.scans("_id") on delete set null,
  "messages"   jsonb not null default '[]'::jsonb,
  "createdAt"  timestamptz not null default now(),
  "updatedAt"  timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- notifications
-- ----------------------------------------------------------------------------
create table if not exists public.notifications (
  "_id"        uuid primary key default gen_random_uuid(),
  "userId"     uuid not null references public.users("_id") on delete cascade,
  "message"    text not null,
  "type"       text not null default 'info' check ("type" in ('info', 'success', 'warning', 'error')),
  "read"       boolean not null default false,
  "link"       text,
  "createdAt"  timestamptz not null default now(),
  "updatedAt"  timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- automations
-- ----------------------------------------------------------------------------
create table if not exists public.automations (
  "_id"         uuid primary key default gen_random_uuid(),
  "userId"      uuid not null references public.users("_id") on delete cascade,
  "name"        text not null,
  "url"         text not null,
  "schedule"    text not null default 'daily' check ("schedule" in ('daily', 'weekly')),
  "enabled"     boolean not null default true,
  "lastRunAt"   timestamptz,
  "nextRunAt"   timestamptz,
  "lastScanId"  uuid references public.scans("_id") on delete set null,
  "createdAt"   timestamptz not null default now(),
  "updatedAt"   timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- api_keys
-- ----------------------------------------------------------------------------
create table if not exists public.api_keys (
  "_id"          uuid primary key default gen_random_uuid(),
  "userId"       uuid not null references public.users("_id") on delete cascade,
  "keyHash"      text not null,
  "keyPrefix"    text not null default 'sk_live_',
  "name"         text not null default 'Default',
  "lastUsedAt"   timestamptz,
  "createdAt"    timestamptz not null default now(),
  "updatedAt"    timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- webhooks
-- ----------------------------------------------------------------------------
create table if not exists public.webhooks (
  "_id"               uuid primary key default gen_random_uuid(),
  "userId"            uuid not null references public.users("_id") on delete cascade,
  "url"               text not null,
  "secret"            text not null default '',
  "enabled"           boolean not null default true,
  "lastTriggeredAt"   timestamptz,
  "lastStatus"        integer,
  "createdAt"         timestamptz not null default now(),
  "updatedAt"         timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- activity_logs
-- ----------------------------------------------------------------------------
create table if not exists public.activity_logs (
  "_id"        uuid primary key default gen_random_uuid(),
  "userId"     uuid not null references public.users("_id") on delete cascade,
  "type"       text not null check ("type" in ('scan', 'report', 'team', 'schedule', 'api', 'billing', 'automation')),
  "title"      text not null,
  "detail"     text not null default '',
  "metadata"   jsonb not null default '{}'::jsonb,
  "link"       text not null default '',
  "createdAt"  timestamptz not null default now(),
  "updatedAt"  timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- webhook_logs
-- ----------------------------------------------------------------------------
create table if not exists public.webhook_logs (
  "_id"        uuid primary key default gen_random_uuid(),
  "userId"     uuid not null references public.users("_id") on delete cascade,
  "webhookId"  uuid references public.webhooks("_id") on delete set null,
  "method"     text not null default 'POST',
  "endpoint"   text not null default '/webhook',
  "status"     integer,
  "payload"    jsonb,
  "error"      text,
  "createdAt"  timestamptz not null default now(),
  "updatedAt"  timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- growth_scores
-- ----------------------------------------------------------------------------
create table if not exists public.growth_scores (
  "_id"                uuid primary key default gen_random_uuid(),
  "userId"             uuid not null unique references public.users("_id") on delete cascade,
  "overall"            integer not null default 0 check ("overall" between 0 and 100),
  "seo"                integer not null default 0 check ("seo" between 0 and 100),
  "performance"        integer not null default 0 check ("performance" between 0 and 100),
  "authority"          integer not null default 0 check ("authority" between 0 and 100),
  "content"            integer not null default 0 check ("content" between 0 and 100),
  "lastCalculatedAt"   timestamptz not null default now(),
  "createdAt"          timestamptz not null default now(),
  "updatedAt"          timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- growth_chats  (GrowthChat.messages[] -> jsonb)
-- ----------------------------------------------------------------------------
create table if not exists public.growth_chats (
  "_id"        uuid primary key default gen_random_uuid(),
  "userId"     uuid not null unique references public.users("_id") on delete cascade,
  "messages"   jsonb not null default '[]'::jsonb,
  "createdAt"  timestamptz not null default now(),
  "updatedAt"  timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- weekly_summaries
-- ----------------------------------------------------------------------------
create table if not exists public.weekly_summaries (
  "_id"               uuid primary key default gen_random_uuid(),
  "userId"            uuid not null references public.users("_id") on delete cascade,
  "weekStart"         timestamptz not null,
  "summary"           text not null default '',
  "scanIds"           uuid[] not null default '{}',
  "performanceDrop"   boolean not null default false,
  "previousWeekAvg"   numeric,
  "currentWeekAvg"    numeric,
  "createdAt"         timestamptz not null default now(),
  "updatedAt"         timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- growth_insights
-- ----------------------------------------------------------------------------
create table if not exists public.growth_insights (
  "_id"             uuid primary key default gen_random_uuid(),
  "userId"          uuid not null references public.users("_id") on delete cascade,
  "title"           text not null,
  "description"     text not null default '',
  "category"        text not null default 'seo' check ("category" in ('seo', 'performance', 'authority', 'content', 'security')),
  "priority"        integer not null default 5 check ("priority" between 1 and 10),
  "status"          text not null default 'pending' check ("status" in ('pending', 'in_progress', 'addressed')),
  "sourceScanIds"   uuid[] not null default '{}',
  "metadata"        jsonb,
  "createdAt"       timestamptz not null default now(),
  "updatedAt"       timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- actions
-- ----------------------------------------------------------------------------
create table if not exists public.actions (
  "_id"               uuid primary key default gen_random_uuid(),
  "userId"            uuid not null references public.users("_id") on delete cascade,
  "growthInsightId"   uuid references public.growth_insights("_id") on delete set null,
  "title"             text not null,
  "description"       text not null default '',
  "category"          text not null default 'seo' check ("category" in ('seo', 'performance', 'authority', 'content', 'security')),
  "priority"          integer not null default 5 check ("priority" between 1 and 10),
  "completedAt"       timestamptz,
  "metadata"          jsonb,
  "createdAt"         timestamptz not null default now(),
  "updatedAt"         timestamptz not null default now()
);

-- ============================================================================
-- Indexes
-- ============================================================================
create index if not exists idx_scans_userId            on public.scans ("userId");
create index if not exists idx_scans_createdAt          on public.scans ("createdAt" desc);
create index if not exists idx_chats_userId             on public.chats ("userId");
create index if not exists idx_notifications_userId     on public.notifications ("userId");
create index if not exists idx_team_members_teamId      on public.team_members ("teamId");
create index if not exists idx_team_members_userId      on public.team_members ("userId");
create index if not exists idx_team_invites_teamId      on public.team_invites ("teamId");
create index if not exists idx_team_invites_token       on public.team_invites ("token");
create index if not exists idx_automations_userId       on public.automations ("userId");
create index if not exists idx_automations_nextRun      on public.automations ("nextRunAt", "enabled");
create index if not exists idx_api_keys_userId          on public.api_keys ("userId");
create index if not exists idx_api_keys_keyHash         on public.api_keys ("keyHash");
create index if not exists idx_webhooks_userId          on public.webhooks ("userId");
create index if not exists idx_activity_logs_user_date  on public.activity_logs ("userId", "createdAt" desc);
create index if not exists idx_webhook_logs_user_date   on public.webhook_logs ("userId", "createdAt" desc);
create index if not exists idx_weekly_summaries_user    on public.weekly_summaries ("userId", "weekStart" desc);
create index if not exists idx_growth_insights_user     on public.growth_insights ("userId", "createdAt" desc);
create index if not exists idx_growth_insights_status   on public.growth_insights ("userId", "status");
create index if not exists idx_actions_user_completed   on public.actions ("userId", "completedAt");
create index if not exists idx_actions_user_created     on public.actions ("userId", "createdAt" desc);

-- ============================================================================
-- updatedAt auto-touch trigger (replaces Mongoose { timestamps: true })
-- ============================================================================
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new."updatedAt" = now();
  return new;
end;
$$ language plpgsql;

do $$
declare
  t text;
begin
  foreach t in array array[
    'users', 'teams', 'team_members', 'scans', 'chats', 'notifications',
    'automations', 'api_keys', 'webhooks', 'activity_logs', 'webhook_logs',
    'growth_scores', 'growth_chats', 'weekly_summaries', 'growth_insights', 'actions'
  ]
  loop
    execute format('drop trigger if exists trg_set_updated_at on public.%I;', t);
    execute format(
      'create trigger trg_set_updated_at before update on public.%I
       for each row execute function public.set_updated_at();', t);
  end loop;
end $$;

-- ============================================================================
-- Row Level Security — enabled with no policies.
-- The backend uses the service_role key (bypasses RLS); the public anon key
-- gets no access. Do NOT expose the service_role key to the frontend.
-- ============================================================================
do $$
declare
  t text;
begin
  foreach t in array array[
    'users', 'teams', 'team_members', 'team_invites', 'scans', 'chats',
    'notifications', 'automations', 'api_keys', 'webhooks', 'activity_logs',
    'webhook_logs', 'growth_scores', 'growth_chats', 'weekly_summaries',
    'growth_insights', 'actions'
  ]
  loop
    execute format('alter table public.%I enable row level security;', t);
  end loop;
end $$;
