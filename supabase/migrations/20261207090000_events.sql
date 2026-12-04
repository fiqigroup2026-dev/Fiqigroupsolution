-- Community events (munaasabado) with RSVP.
--
-- Staff publish meetings, trainings, celebrations, du'a gatherings and
-- volunteer days — per country branch, like everything else (country from
-- the creator's branch, "branch scope" policy). The public sees published
-- events through events_public, with how many people are coming.
--
-- RSVP is anonymous by default: the same random id the app keeps for
-- reactions, plus an optional first name the organisers see. A phone that
-- RSVPs gets a reminder from the app itself (a local notification), so
-- nothing about who is coming leaves the organisation.
-- A newly published event notifies phones in its country (push "munaasabad",
-- switched by the same "olole_cusub" setting as new campaigns).

create table if not exists public.events (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  title        text not null check (char_length(btrim(title)) between 3 and 140),
  description  text check (description is null or char_length(description) <= 4000),
  kind         text not null default 'kulan' check (kind in ('kulan', 'tababar', 'xaflad', 'duco', 'mutadawac', 'kale')),
  starts_at    timestamptz not null,
  ends_at      timestamptz check (ends_at is null or ends_at > starts_at),
  location     text check (location is null or char_length(location) <= 200),
  online_url   text check (online_url is null or (online_url ~ '^https://' and char_length(online_url) <= 500)),
  cover_url    text check (cover_url is null or char_length(cover_url) <= 500),
  capacity     int check (capacity is null or capacity between 1 and 100000),
  campaign_id  uuid references public.campaigns (id) on delete set null,
  country      text references public.countries (code),
  is_published boolean not null default false,
  created_by   uuid references public.profiles (id) on delete set null
);
create index if not exists events_starts_idx on public.events (starts_at);
create index if not exists events_country_idx on public.events (country);
comment on table public.events is 'Munaasabadaha bulshada (kulan, tababar, xaflad, duco, maalin mutadawac)';

create table if not exists public.event_rsvps (
  event_id   uuid not null references public.events (id) on delete cascade,
  voter      text not null check (voter ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  name       text check (name is null or char_length(btrim(name)) between 1 and 80),
  country    text references public.countries (code),
  created_at timestamptz not null default now(),
  primary key (event_id, voter)
);
create index if not exists event_rsvps_voter_idx on public.event_rsvps (voter, created_at);

alter table public.events enable row level security;
alter table public.event_rsvps enable row level security;

-- events: staff read and write; head office deletes any, a branch its own (branch scope).
drop policy if exists "staff read events" on public.events;
create policy "staff read events" on public.events for select to authenticated
  using (public.has_role('maamule', 'xisaabiye', 'guddi'));
drop policy if exists "staff add events" on public.events;
create policy "staff add events" on public.events for insert to authenticated
  with check (public.has_role('maamule', 'xisaabiye', 'guddi'));
drop policy if exists "staff edit events" on public.events;
create policy "staff edit events" on public.events for update to authenticated
  using (public.has_role('maamule', 'xisaabiye', 'guddi')) with check (public.has_role('maamule', 'xisaabiye', 'guddi'));
drop policy if exists "maamule removes events" on public.events;
create policy "maamule removes events" on public.events for delete to authenticated
  using (public.has_role('maamule'));
drop policy if exists "branch scope" on public.events;
create policy "branch scope" on public.events as restrictive for all to authenticated
  using ((select public.my_branch()) is null or country = (select public.my_branch()))
  with check ((select public.my_branch()) is null or country = (select public.my_branch()));
drop policy if exists "2fa insert events" on public.events;
create policy "2fa insert events" on public.events as restrictive for insert to authenticated with check (public.mfa_ok());
drop policy if exists "2fa update events" on public.events;
create policy "2fa update events" on public.events as restrictive for update to authenticated using (public.mfa_ok()) with check (public.mfa_ok());
drop policy if exists "2fa delete events" on public.events;
create policy "2fa delete events" on public.events as restrictive for delete to authenticated using (public.mfa_ok());

-- RSVPs: staff of the event's branch see who said they are coming; nobody writes directly.
drop policy if exists "staff read rsvps" on public.event_rsvps;
create policy "staff read rsvps" on public.event_rsvps for select to authenticated
  using (public.has_role('maamule', 'xisaabiye', 'guddi'));
drop policy if exists "branch scope" on public.event_rsvps;
create policy "branch scope" on public.event_rsvps as restrictive for all to authenticated
  using ((select public.my_branch()) is null or country = (select public.my_branch()))
  with check ((select public.my_branch()) is null or country = (select public.my_branch()));

drop trigger if exists events_set_updated_at on public.events;
create trigger events_set_updated_at before update on public.events
  for each row execute function public.set_updated_at();

/** New events take the creator's branch, and record who made them. */
create or replace function public.event_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'events' then
    new.country := coalesce(new.country, public.my_branch());
    new.created_by := coalesce((select auth.uid()), new.created_by);
  else
    select e.country into new.country from public.events e where e.id = new.event_id;
  end if;
  return new;
end; $$;

drop trigger if exists events_defaults on public.events;
create trigger events_defaults before insert on public.events
  for each row execute function public.event_defaults();
drop trigger if exists event_rsvps_defaults on public.event_rsvps;
create trigger event_rsvps_defaults before insert on public.event_rsvps
  for each row execute function public.event_defaults();

/** When an event moves to another branch, its RSVPs follow. */
create or replace function public.event_country_cascade()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.country is distinct from old.country then
    update public.event_rsvps set country = new.country where event_id = new.id;
  end if;
  return null;
end; $$;
drop trigger if exists events_country_cascade on public.events;
create trigger events_country_cascade after update of country on public.events
  for each row execute function public.event_country_cascade();

-- ------------------------------------------------------------- public view
create or replace view public.events_public as
  select e.id, e.title, e.description, e.kind, e.starts_at, e.ends_at, e.location, e.online_url, e.cover_url,
         e.capacity, e.country, c.slug as campaign_slug, c.title as campaign_title,
         (select count(*)::int from public.event_rsvps r where r.event_id = e.id) as going
  from public.events e
  left join public.campaigns c on c.id = e.campaign_id and c.is_published
  where e.is_published
    and coalesce(e.ends_at, e.starts_at + interval '3 hours') > now() - interval '30 days';
grant select on public.events_public to anon, authenticated;

/** Say you are coming (or not any more). Returns how many are coming now. */
create or replace function public.rsvp(p_event uuid, p_voter text, p_on boolean default true, p_name text default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare e public.events; n int; nm text := nullif(left(btrim(coalesce(p_name, '')), 80), '');
begin
  if coalesce(p_voter, '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Aqoonsi khaldan.' using errcode = '22023';
  end if;
  select * into e from public.events where id = p_event and is_published;
  if e.id is null then raise exception 'Munaasabaddan lama helin.' using errcode = 'P0002'; end if;
  if coalesce(p_on, true) then
    if coalesce(e.ends_at, e.starts_at + interval '3 hours') < now() then
      raise exception 'Munaasabaddan way dhammaatay.' using errcode = '22023';
    end if;
    if not exists (select 1 from public.event_rsvps where event_id = e.id and voter = p_voter) then
      select count(*) into n from public.event_rsvps where voter = p_voter and created_at > now() - interval '1 hour';
      if n >= 30 then raise exception 'Wax yar sug.' using errcode = '54000'; end if;
      if e.capacity is not null and (select count(*) from public.event_rsvps where event_id = e.id) >= e.capacity then
        raise exception 'Munaasabaddan way buuxsantay.' using errcode = '54000';
      end if;
    end if;
    insert into public.event_rsvps (event_id, voter, name) values (e.id, p_voter, nm)
    on conflict (event_id, voter) do update set name = coalesce(excluded.name, public.event_rsvps.name);
  else
    delete from public.event_rsvps where event_id = e.id and voter = p_voter;
  end if;
  return (select count(*)::int from public.event_rsvps where event_id = e.id);
end; $$;
revoke all on function public.rsvp(uuid, text, boolean, text) from public;
grant execute on function public.rsvp(uuid, text, boolean, text) to anon, authenticated;

-- ------------------------------------------------- push: a new event
alter table public.push_outbox drop constraint if exists push_outbox_event_check;
alter table public.push_outbox add constraint push_outbox_event_check
  check (event in ('war', 'olole_cusub', 'codsi', 'fariin', 'munaasabad'));

create or replace function public.push_on_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_published and (tg_op = 'INSERT' or not old.is_published) and new.starts_at > now() then
    perform public.push_enqueue('munaasabad', new.id::text, new.country);
  end if;
  return null;
end; $$;
drop trigger if exists events_push on public.events;
create trigger events_push after insert or update of is_published on public.events
  for each row execute function public.push_on_event();
