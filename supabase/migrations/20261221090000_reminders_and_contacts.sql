-- =====================================================================
-- Reminders, and a record of who was contacted
--
-- 1. donor_contacts: every receipt sent, reminder and thank-you, with who
--    sent it and when. The portal's WhatsApp buttons write here through
--    log_contact(). WhatsApp can't tell us a message really went, so a
--    press of the button counts, and "Calaamadi" marks one sent another
--    way (SMS, in person). Treasurers then see "receipt sent yesterday by
--    Faadumo" instead of sending it twice, and a list of receipts nobody
--    has sent yet. Staff read it within their branch; kept two years.
--
-- 2. Two app reminders, run by pg_cron:
--      fiqi-dues-reminders    1st of the month, 09:00 Mogadishu: members
--                             with the app whose month isn't recorded as
--                             paid ("xubinnimo")
--      fiqi-pledge-reminders  daily, 09:00 Mogadishu: a pledge made while
--                             signed in, once, when it falls due
--                             ("ballanqaad")
--    Each reminder is also written to donor_contacts (channel 'app'), so
--    the treasurer sees it went. Phones can switch reminders off (a new
--    "xasuusin" switch), and head office can stop both jobs
--    (org_settings.notify.xasuusin, Dejinta -> Nidaamka).
-- =====================================================================

/* ----------------------------------------------------- 1. who was contacted */

create table if not exists public.donor_contacts (
  id               bigint generated always as identity primary key,
  at               timestamptz not null default now(),
  kind             text not null check (kind in ('rasiid', 'ballanqaad', 'xubinnimo', 'mahadsanid', 'war')),
  channel          text not null check (channel in ('whatsapp', 'kale', 'app')),
  contribution_id  uuid references public.contributions (id) on delete cascade,
  member_id        uuid references public.members (id) on delete cascade,
  phone_key        text check (phone_key is null or phone_key ~ '^[0-9]{7,9}$'),   -- last nine digits
  period           date,                                                         -- the dues month
  by_id            uuid references public.profiles (id) on delete set null,
  by_name          text,
  country          text references public.countries (code)
);
comment on table public.donor_contacts is
  'Cidda lala xiriiray: rasiidyo la diray, xasuusin iyo mahadnaq. Waxaa qora log_contact() iyo shaqooyinka xasuusinta.';

create index if not exists donor_contacts_contribution_idx on public.donor_contacts (contribution_id) where contribution_id is not null;
create index if not exists donor_contacts_member_idx on public.donor_contacts (member_id, period) where member_id is not null;
create index if not exists donor_contacts_phone_idx on public.donor_contacts (phone_key) where phone_key is not null;
create index if not exists donor_contacts_at_idx on public.donor_contacts (at desc);

alter table public.donor_contacts enable row level security;
drop policy if exists "staff read contacts in their branch" on public.donor_contacts;
create policy "staff read contacts in their branch" on public.donor_contacts for select to authenticated
  using (public.has_role('maamule', 'xisaabiye', 'guddi') and public.branch_ok(country));
-- No insert, update or delete policy: only log_contact() and the jobs write.
revoke all on public.donor_contacts from anon;
revoke insert, update, delete, truncate on public.donor_contacts from authenticated;

/** Record that a donor or member was contacted. Treasurers and administrators, in their branch. */
create or replace function public.log_contact(p_kind text, p_contribution uuid default null, p_member uuid default null,
                                              p_phone text default null, p_channel text default 'whatsapp')
returns public.donor_contacts
language plpgsql
security definer
set search_path = ''
as $$
declare
  me   public.profiles;
  c    public.contributions;
  m    public.members;
  k    text;
  ctry text;
  per  date;
  r    public.donor_contacts;
begin
  select * into me from public.profiles where id = (select auth.uid()) and is_active;
  if me.id is null or me.role not in ('maamule', 'xisaabiye') then
    raise exception 'Xisaabiyaha ama maamulaha oo keliya.' using errcode = '42501';
  end if;
  if not public.mfa_ok() then
    raise exception 'Xaqiijinta labaad (2FA) ayaa loo baahan yahay.' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('rasiid', 'ballanqaad', 'xubinnimo', 'mahadsanid', 'war') then
    raise exception 'Nooca xiriirka lama yaqaan.' using errcode = '22023';
  end if;
  if coalesce(p_channel, '') not in ('whatsapp', 'kale') then
    raise exception 'Habka xiriirka lama yaqaan.' using errcode = '22023';
  end if;

  if p_contribution is not null then
    select * into c from public.contributions where id = p_contribution;
    if c.id is null then raise exception 'Tabaruca lama helin.' using errcode = 'P0002'; end if;
    ctry := c.country;
    k := right(regexp_replace(coalesce(c.donor_phone, ''), '\D', '', 'g'), 9);
  end if;
  if p_member is not null then
    select * into m from public.members where id = p_member;
    if m.id is null then raise exception 'Xubinta lama helin.' using errcode = 'P0002'; end if;
    ctry := coalesce(ctry, m.country);
    per := date_trunc('month', (now() at time zone 'Africa/Mogadishu'))::date;
    k := coalesce(nullif(k, ''), right(regexp_replace(coalesce(m.phone, ''), '\D', '', 'g'), 9));
  end if;
  if p_phone is not null and length(regexp_replace(p_phone, '\D', '', 'g')) >= 7 then
    k := right(regexp_replace(p_phone, '\D', '', 'g'), 9);
  end if;
  if length(coalesce(k, '')) < 7 then k := null; end if;

  if p_kind = 'rasiid' and (c.id is null or c.status <> 'la helay') then
    raise exception 'Rasiid wuxuu u baahan yahay tabaruc la helay.' using errcode = '22023';
  end if;
  if p_kind = 'ballanqaad' and (c.id is null or c.status <> 'ballanqaad') then
    raise exception 'Xasuusinta ballanqaadku waxay u baahan tahay ballanqaad furan.' using errcode = '22023';
  end if;
  if p_kind = 'xubinnimo' and m.id is null then
    raise exception 'Xasuusinta xubinnimadu waxay u baahan tahay xubin.' using errcode = '22023';
  end if;
  if p_kind in ('mahadsanid', 'war') and k is null and c.id is null then
    raise exception 'Taleefan ama tabaruc ayaa loo baahan yahay.' using errcode = '22023';
  end if;

  ctry := coalesce(ctry, me.branch);
  if not public.branch_ok(ctry) then
    raise exception 'Tani waxay ka tirsan tahay laan kale.' using errcode = '42501';
  end if;

  -- A double click is one contact.
  select * into r from public.donor_contacts d
   where d.kind = p_kind and d.by_id = me.id and d.at > now() - interval '1 minute'
     and d.contribution_id is not distinct from c.id and d.member_id is not distinct from m.id
     and d.phone_key is not distinct from k
   order by d.id desc limit 1;
  if r.id is not null then return r; end if;

  insert into public.donor_contacts (kind, channel, contribution_id, member_id, phone_key, period, by_id, by_name, country)
  values (p_kind, p_channel, c.id, m.id, k, per, me.id, me.full_name, ctry)
  returning * into r;
  return r;
end;
$$;
revoke all on function public.log_contact(text, uuid, uuid, text, text) from public, anon;
grant execute on function public.log_contact(text, uuid, uuid, text, text) to authenticated;

/* ----------------------------------------------------- 2. app reminders */

alter table public.push_outbox drop constraint if exists push_outbox_event_check;
alter table public.push_outbox add constraint push_outbox_event_check
  check (event in ('war', 'olole_cusub', 'codsi', 'fariin', 'munaasabad', 'codbixin', 'ogeysiis_bulsho', 'ururiye',
                   'xubinnimo', 'ballanqaad'));

-- A fifth switch on the phone: reminders about my dues and my pledges.
create or replace function public.push_clean_prefs(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'war',         coalesce((p ->> 'war')::boolean, true),
    'olole_cusub', coalesce((p ->> 'olole_cusub')::boolean, true),
    'codsi',       coalesce((p ->> 'codsi')::boolean, true),
    'fariin',      coalesce((p ->> 'fariin')::boolean, true),
    'xasuusin',    coalesce((p ->> 'xasuusin')::boolean, true))
$$;
alter table public.push_devices
  alter column prefs set default '{"war": true, "olole_cusub": true, "codsi": true, "fariin": true, "xasuusin": true}'::jsonb;

/** Head office's switch for both reminder jobs (on unless turned off). */
create or replace function public.reminders_on()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select (s.notify ->> 'xasuusin')::boolean from public.org_settings s where s.id = 1), true)
$$;

/** A phone of this account that still takes reminders. */
create or replace function public.wants_reminders(p_profile uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.push_devices d
                  where d.profile_id = p_profile and d.disabled_at is null
                    and coalesce((d.prefs ->> 'xasuusin')::boolean, true))
$$;

/** 1st of the month: members with the app whose month isn't recorded as paid. Once a month each. */
create or replace function public.job_dues_reminders()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  mon date := date_trunc('month', (now() at time zone 'Africa/Mogadishu'))::date;
  r   record;
  n   int := 0;
begin
  if not public.reminders_on() then return 0; end if;
  for r in
    select m.id, m.country
      from public.members m
     where m.is_active and m.profile_id is not null and m.joined_on <= mon
       and not exists (select 1 from public.contributions c
                        where c.member_id = m.id and c.period = mon and c.status = 'la helay')
       and public.wants_reminders(m.profile_id)
       and not exists (select 1 from public.donor_contacts k
                        where k.member_id = m.id and k.period = mon and k.kind = 'xubinnimo' and k.channel = 'app')
  loop
    insert into public.donor_contacts (kind, channel, member_id, period, by_name, country)
    values ('xubinnimo', 'app', r.id, mon, 'App-ka', r.country);
    perform public.push_enqueue('xubinnimo', r.id::text, to_char(mon, 'YYYY-MM'));
    n := n + 1;
  end loop;
  return n;
end;
$$;

/** Daily: a pledge made while signed in, once, on (or within 30 days after) its due date. */
create or replace function public.job_pledge_reminders()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Africa/Mogadishu')::date;
  r     record;
  n     int := 0;
begin
  if not public.reminders_on() then return 0; end if;
  for r in
    select c.id, c.country
      from public.contributions c
     where c.status = 'ballanqaad' and c.profile_id is not null and c.due_on is not null
       and c.due_on <= today and c.due_on > today - 30
       and public.wants_reminders(c.profile_id)
       and not exists (select 1 from public.donor_contacts k
                        where k.contribution_id = c.id and k.kind = 'ballanqaad' and k.channel = 'app')
  loop
    insert into public.donor_contacts (kind, channel, contribution_id, by_name, country)
    values ('ballanqaad', 'app', r.id, 'App-ka', r.country);
    perform public.push_enqueue('ballanqaad', r.id::text, null);
    n := n + 1;
  end loop;
  return n;
end;
$$;

/** Daily tidy-up: error reports after 60 days, the contact record after two years. */
create or replace function public.job_prune()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare a int; b int;
begin
  delete from public.client_errors where day < current_date - 60;
  get diagnostics a = row_count;
  delete from public.donor_contacts where at < now() - interval '2 years';
  get diagnostics b = row_count;
  return a + b;
end;
$$;

revoke all on function public.reminders_on() from public, anon, authenticated;
revoke all on function public.wants_reminders(uuid) from public, anon, authenticated;
revoke all on function public.job_dues_reminders() from public, anon, authenticated;
revoke all on function public.job_pledge_reminders() from public, anon, authenticated;
revoke all on function public.job_prune() from public, anon, authenticated;

-- The schedule (UTC; Mogadishu is UTC+3).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('fiqi-dues-reminders', '0 6 1 * *', 'select public.job_dues_reminders()');    -- 1st, 09:00
    perform cron.schedule('fiqi-pledge-reminders', '0 6 * * *', 'select public.job_pledge_reminders()'); -- daily, 09:00
  end if;
end $$;
