-- =====================================================================
-- Live updates, and edits that can't silently undo someone else's
--
-- 1. live_versions: one counter per area of the site. A change to a table
--    bumps its area's counter, once per statement (importing a hundred
--    gifts is one bump, not a hundred). The website, the app and the portal
--    listen to this one small table over Supabase Realtime and quietly
--    refresh what they show: a gift recorded in the portal appears on the
--    project page and in the app within seconds, without anyone reloading.
--
--    Nothing personal travels on it, only area names and numbers. The
--    'staff' area (help requests, messages, online payments in progress,
--    accounts) can be read by staff only.
--
--    Left out on purpose: anonymous reactions, poll votes and RSVPs. They
--    can come in bursts, and every phone refreshing on every tap would be
--    a storm; their counts refresh with everything else.
--
-- 2. updated_at on contributions (new), and kept current on expenses (the
--    column existed, but nothing moved it). The portal and the app now save
--    an edit only if the row is still the one the person opened. Two people
--    correcting the same gift can't undo each other, and nobody can approve
--    an expense whose amount changed while they were looking at it.
-- =====================================================================

/* ------------------------------------------------------ 1. live updates */

create table if not exists public.live_versions (
  area        text primary key
              check (area in ('campaigns', 'money', 'updates', 'events', 'community', 'wells', 'settings', 'staff')),
  version     bigint not null default 0,
  changed_at  timestamptz not null default now()
);

comment on table public.live_versions is
  'Tiriye qayb kasta: marka xogtu isbeddesho, bogga, app-ka iyo portalku way is cusboonaysiiyaan (Realtime). Wax shakhsi ah kuma jiraan.';

insert into public.live_versions (area)
values ('campaigns'), ('money'), ('updates'), ('events'), ('community'), ('wells'), ('settings'), ('staff')
on conflict (area) do nothing;

alter table public.live_versions enable row level security;
revoke all on public.live_versions from anon, authenticated;
grant select on public.live_versions to anon, authenticated;

drop policy if exists "live versions: public areas, staff area for staff" on public.live_versions;
create policy "live versions: public areas, staff area for staff" on public.live_versions
  for select to anon, authenticated
  using (area <> 'staff' or public.has_role('maamule', 'xisaabiye', 'guddi'));

-- Runs as the table's owner, so a member's own write (a reply, a fundraiser)
-- can move the counter without being able to write to it directly.
-- Once per area per transaction: a gift that also touches a match, a
-- fundraiser and the outbox is still one message to every screen.
create or replace function public.bump_live()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  k text := 'fiqi.live_' || tg_argv[0];
begin
  if current_setting(k, true) = 'y' then return null; end if;
  perform set_config(k, 'y', true);  -- true: forgotten when the transaction ends
  update public.live_versions
     set version = version + 1, changed_at = now()
   where area = tg_argv[0];
  return null;
end;
$$;

revoke execute on function public.bump_live() from public, anon, authenticated;

do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('campaigns', 'campaigns'),
      ('contributions', 'money'), ('expenses', 'money'), ('campaign_matches', 'money'),
      ('campaign_updates', 'updates'), ('update_comments', 'updates'),
      ('events', 'events'),
      ('polls', 'community'), ('notices', 'community'), ('fundraisers', 'community'),
      ('fundraiser_updates', 'community'), ('support_messages', 'community'),
      ('wells', 'wells'),
      ('org_settings', 'settings'), ('countries', 'settings'),
      ('help_requests', 'staff'), ('help_request_notes', 'staff'), ('contact_messages', 'staff'),
      ('volunteers', 'staff'), ('payment_intents', 'staff'), ('card_payments', 'staff'),
      ('money_accounts', 'staff'), ('account_transfers', 'staff'), ('account_checks', 'staff'),
      ('closed_periods', 'staff'), ('beneficiaries', 'staff'), ('members', 'staff'),
      ('invitations', 'staff'), ('role_requests', 'staff'), ('user_invites', 'staff'), ('profiles', 'staff')
    ) as x (tbl, area)
  loop
    if to_regclass('public.' || t.tbl) is null then continue; end if;
    execute format('drop trigger if exists %I on public.%I', t.tbl || '_live', t.tbl);
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each statement execute function public.bump_live(%L)',
      t.tbl || '_live', t.tbl, t.area);
  end loop;
end
$$;

-- Realtime sends each change of this table to whoever may read the row.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'live_versions') then
    alter publication supabase_realtime add table public.live_versions;
  end if;
end
$$;

/* ----------------------------------------------------- 2. safe edits */

alter table public.contributions add column if not exists updated_at timestamptz not null default now();

drop trigger if exists contributions_set_updated_at on public.contributions;
create trigger contributions_set_updated_at
  before update on public.contributions
  for each row execute function public.set_updated_at();

drop trigger if exists expenses_set_updated_at on public.expenses;
create trigger expenses_set_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();

comment on column public.contributions.updated_at is
  'Goorta ugu dambeysay ee wax laga beddelay. Portalku wuu hubiyaa ka hor inta uusan kaydin, si aan qof kale isbeddelkiisa loo tirtirin.';
