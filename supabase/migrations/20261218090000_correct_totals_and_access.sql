-- =====================================================================
-- Totals that stay right at any size, and tighter staff access
--
-- 1. The API returns at most 1,000 rows per request. Pages that added up
--    gifts and expenses row by row (the public statement, the app's
--    community accounts and home chart) would quietly undercount past
--    1,000. Two small views give them the sums ready-made:
--      ledger_public       money in and out by month, fund, currency,
--                          project and zakat category, with counts
--      gifts_daily_public  gifts by day, for the app's eight-week chart
--    Both read only the existing public views (published projects,
--    received gifts, approved expenses): nothing new becomes public.
--
-- 2. Two-step sign-in is now required for committee members (guddi) too:
--    they approve expenses and confirm proofs.
--
-- 3. role_requests also carries requests to reset a staff member's
--    two-step sign-in, decided by a second administrator (kind).
--
-- 4. Hygiene from the Supabase advisor: trigger functions can't be called
--    over the API, and campaign_phase gets a fixed search_path.
-- =====================================================================

/* ------------------------------------------------- 1. totals as views */

create or replace view public.ledger_public with (security_invoker = true) as
select 'in'::text                                as kind,
       date_trunc('month', g.received_on)::date  as month,
       g.fund::text                              as fund,
       g.currency,
       g.campaign_id,
       null::text                                as zakat_category,
       sum(g.amount)                             as amount,
       count(*)::int                             as n
  from public.contributions_public g
 group by 2, 3, 4, 5
union all
select 'out',
       date_trunc('month', e.spent_on)::date,
       e.fund::text,
       e.currency,
       e.campaign_id,
       e.zakat_category::text,
       sum(e.amount),
       count(*)::int
  from public.expenses_public e
 group by 2, 3, 4, 5, 6;

comment on view public.ledger_public is
  'Lacagta soo gashay iyo baxday bil kasta (sanduuq, lacag, olole, qaybta zakada) — wadarro iyo tiro, magacyo la’aan. Waxay ka akhrisaa aragtiyaha dadweynaha oo keliya.';

create or replace view public.gifts_daily_public with (security_invoker = true) as
select g.received_on   as day,
       g.currency,
       sum(g.amount)   as amount,
       count(*)::int   as n
  from public.contributions_public g
 group by 1, 2;

comment on view public.gifts_daily_public is 'Tabarucyada maalin kasta — wadar iyo tiro, magacyo la’aan.';

grant select on public.ledger_public, public.gifts_daily_public to anon, authenticated;

/* --------------------------------------- 2. two-step for the committee */

create or replace function public.mfa_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- the roles that move or approve money act only after the second step
  select not public.has_role('maamule', 'xisaabiye', 'guddi')
      or coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2';
$$;

/* ------------------------------- 3. two-step resets need a second admin */

alter table public.role_requests
  add column if not exists kind text not null default 'role' check (kind in ('role', 'reset_2fa'));

drop index if exists public.role_requests_one_open;
create unique index role_requests_one_open on public.role_requests (user_id, kind) where status = 'sugaya';

comment on column public.role_requests.kind is
  'role = door awood leh; reset_2fa = dib u dejinta laba-tallaabada qof shaqaale ah (maamule labaad ayaa ansixiya)';

/* ------------------------------------------------------- 4. hygiene */

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end
$$;

alter function public.campaign_phase(text, boolean, date) set search_path = '';
