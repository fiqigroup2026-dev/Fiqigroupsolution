-- Engagement: push notifications for the app, and reactions on news.
--
-- PUSH. A phone that allows notifications registers its Expo push token
-- (push_register). The token is the device's credential: every push_* call
-- takes it, and no API key can read the tables. A device can
--   - follow campaigns         → news and proofs of work from them ("war"),
--   - ask for new campaigns     → in its country, or for everyone ("olole_cusub"),
--   - watch its help request    → status changes ("codsi"; proven with the
--                                 reference and the phone's last 4 digits),
--   - get its chat messages     → direct messages, groups, and replies from
--                                 the organisation, while signed in ("fariin").
-- Donors who gave while signed in get their campaigns' news without following.
-- Events land in push_outbox and are handed to the ogeysiis Edge Function
-- (the same pg_net hook and key as email), which sends them through Expo.
-- Signing out unlinks the device from the account (push_register again).
--
-- REACTIONS. "Duco", "Mahadsanid" and "❤️" on published news and proofs.
-- Anonymous: a random id kept on the device, one of each kind per update,
-- throttled. Only the counts are public (update_reaction_counts).

-- ============================================================= devices ==

create table if not exists public.push_devices (
  id            uuid primary key default gen_random_uuid(),
  token         text not null unique check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$'),
  platform      text check (platform is null or platform in ('ios', 'android', 'web')),
  profile_id    uuid references public.profiles (id) on delete set null,
  country       text references public.countries (code),
  prefs         jsonb not null default '{"war": true, "olole_cusub": true, "codsi": true, "fariin": true}'::jsonb,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  disabled_at   timestamptz,
  tries         int not null default 0,          -- failed help-request proofs this hour
  tries_at      timestamptz
);
create index if not exists push_devices_profile_idx on public.push_devices (profile_id) where disabled_at is null;
create index if not exists push_devices_country_idx on public.push_devices (country) where disabled_at is null;
comment on table public.push_devices is 'Taleefannada ogeysiisyada (Expo push). Lagu maareeyo push_* oo keliya.';

create table if not exists public.push_follows (
  device_id   uuid not null references public.push_devices (id) on delete cascade,
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (device_id, campaign_id)
);
create index if not exists push_follows_campaign_idx on public.push_follows (campaign_id);

create table if not exists public.push_watches (
  device_id   uuid not null references public.push_devices (id) on delete cascade,
  request_id  uuid not null references public.help_requests (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (device_id, request_id)
);
create index if not exists push_watches_request_idx on public.push_watches (request_id);

create table if not exists public.push_outbox (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  event      text not null check (event in ('war', 'olole_cusub', 'codsi', 'fariin')),
  ref_id     text not null,
  detail     text,
  status     text not null default 'sugaya' check (status in ('sugaya', 'la diray', 'khalad', 'madhan')),
  sent       int not null default 0,
  error      text,
  sent_at    timestamptz
);
create index if not exists push_outbox_waiting_idx on public.push_outbox (created_at) where status = 'sugaya';

alter table public.push_devices enable row level security;
alter table public.push_follows enable row level security;
alter table public.push_watches enable row level security;
alter table public.push_outbox  enable row level security;
-- No policies: the public and staff reach these only through the functions
-- below; the Edge Function uses the service role. Head office may look at
-- the outbox to see whether notifications go out.
drop policy if exists "head office reads the push outbox" on public.push_outbox;
create policy "head office reads the push outbox" on public.push_outbox for select to authenticated
  using (public.has_role('maamule') and (select public.my_branch()) is null);

/** Only the four known switches, as booleans. */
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
    'fariin',      coalesce((p ->> 'fariin')::boolean, true))
$$;

/**
 * Register (or refresh) this phone. Links it to the signed-in account, or
 * unlinks it when called signed out. Returns the device's settings.
 */
create or replace function public.push_register(p_token text, p_platform text default null, p_country text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  tok  text := btrim(coalesce(p_token, ''));
  ctry text := (select c.code from public.countries c where c.code = upper(btrim(coalesce(p_country, ''))) and c.is_active);
  plat text := case when p_platform in ('ios', 'android', 'web') then p_platform end;
  d    public.push_devices;
  n    int;
begin
  if tok !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$' then
    raise exception 'Calaamadda ogeysiisku sax ma aha.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.push_devices where token = tok) then
    select count(*) into n from public.push_devices where created_at > now() - interval '10 minutes';
    if n >= 300 then raise exception 'Isku day mar kale dhowr daqiiqo kadib.' using errcode = '54000'; end if;
  end if;
  insert into public.push_devices (token, platform, profile_id, country)
  values (tok, plat, (select auth.uid()), ctry)
  on conflict (token) do update
    set platform = coalesce(excluded.platform, public.push_devices.platform),
        profile_id = (select auth.uid()),
        country = coalesce(excluded.country, public.push_devices.country),
        last_seen_at = now(),
        disabled_at = null
  returning * into d;
  return jsonb_build_object('prefs', d.prefs, 'country', d.country,
    'follows', coalesce((select jsonb_agg(c.slug order by f.created_at desc)
                         from public.push_follows f join public.campaigns c on c.id = f.campaign_id
                         where f.device_id = d.id), '[]'::jsonb));
end; $$;

create or replace function public.push_prefs(p_token text, p_prefs jsonb, p_country text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare d public.push_devices;
begin
  update public.push_devices
     set prefs = public.push_clean_prefs(coalesce(p_prefs, prefs)),
         country = coalesce((select c.code from public.countries c where c.code = upper(btrim(coalesce(p_country, ''))) and c.is_active), country),
         last_seen_at = now()
   where token = btrim(coalesce(p_token, '')) and disabled_at is null
  returning * into d;
  if d.id is null then raise exception 'Taleefankan ogeysiis uma diiwaan gashna.' using errcode = 'P0002'; end if;
  return d.prefs;
end; $$;

/** Follow (or stop following) a published campaign. Returns whether it is followed now. */
create or replace function public.push_follow(p_token text, p_campaign_slug text, p_on boolean default true)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare dev uuid; cid uuid; n int;
begin
  select id into dev from public.push_devices where token = btrim(coalesce(p_token, '')) and disabled_at is null;
  if dev is null then raise exception 'Taleefankan ogeysiis uma diiwaan gashna.' using errcode = 'P0002'; end if;
  select id into cid from public.campaigns where slug = p_campaign_slug and is_published;
  if cid is null then raise exception 'Ololahan lama helin.' using errcode = 'P0002'; end if;
  if coalesce(p_on, true) then
    select count(*) into n from public.push_follows where device_id = dev;
    if n >= 200 then raise exception 'Waxaad raacaysaa ololayaal aad u badan.' using errcode = '54000'; end if;
    insert into public.push_follows (device_id, campaign_id) values (dev, cid) on conflict do nothing;
    return true;
  end if;
  delete from public.push_follows where device_id = dev and campaign_id = cid;
  return false;
end; $$;

/**
 * Tell this phone when a help request changes. Proven like help_status: the
 * reference and the last four digits of the phone it was sent with. Five
 * wrong tries an hour per phone, so the digits can't be guessed.
 */
create or replace function public.push_watch_request(p_token text, p_ref text, p_phone_last4 text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare d public.push_devices; rid uuid; last4 text := regexp_replace(coalesce(p_phone_last4, ''), '\D', '', 'g');
begin
  select * into d from public.push_devices where token = btrim(coalesce(p_token, '')) and disabled_at is null;
  if d.id is null then raise exception 'Taleefankan ogeysiis uma diiwaan gashna.' using errcode = 'P0002'; end if;
  if d.tries_at is not null and d.tries_at > now() - interval '1 hour' and d.tries >= 5 then
    raise exception 'Isku day badan. Sug saacad kadib.' using errcode = '54000';
  end if;
  select h.id into rid from public.help_requests h
   where h.ref_code = upper(btrim(coalesce(p_ref, '')))
     and char_length(last4) = 4
     and right(regexp_replace(h.phone, '\D', '', 'g'), 4) = last4;
  if rid is null then
    update public.push_devices
       set tries = case when tries_at is null or tries_at < now() - interval '1 hour' then 1 else tries + 1 end,
           tries_at = case when tries_at is null or tries_at < now() - interval '1 hour' then now() else tries_at end
     where id = d.id;
    return false;
  end if;
  insert into public.push_watches (device_id, request_id) values (d.id, rid) on conflict do nothing;
  return true;
end; $$;

create or replace function public.push_unregister(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.push_devices set disabled_at = now(), profile_id = null where token = btrim(coalesce(p_token, ''));
$$;

revoke all on function public.push_register(text, text, text) from public;
revoke all on function public.push_prefs(text, jsonb, text) from public;
revoke all on function public.push_follow(text, text, boolean) from public;
revoke all on function public.push_watch_request(text, text, text) from public;
revoke all on function public.push_unregister(text) from public;
grant execute on function public.push_register(text, text, text) to anon, authenticated;
grant execute on function public.push_prefs(text, jsonb, text) to anon, authenticated;
grant execute on function public.push_follow(text, text, boolean) to anon, authenticated;
grant execute on function public.push_watch_request(text, text, text) to anon, authenticated;
grant execute on function public.push_unregister(text) to anon, authenticated;

-- ======================================================== the outbox ==

/** Queue a notification and wake the sender (same hook and key as email). */
create or replace function public.push_enqueue(p_event text, p_ref text, p_detail text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare oid bigint; url text; key text;
begin
  -- Nobody to tell: skip the work entirely.
  if not exists (select 1 from public.push_devices where disabled_at is null) then return; end if;
  -- A burst of chat messages in one conversation becomes one notification.
  if p_event = 'fariin' and exists (select 1 from public.push_outbox o where o.event = 'fariin' and o.detail = p_detail
                                      and o.status = 'sugaya' and o.created_at > now() - interval '20 seconds') then
    return;
  end if;
  insert into public.push_outbox (event, ref_id, detail) values (p_event, p_ref, p_detail) returning id into oid;
  select value into url from public.integration_secrets where name = 'ogeysiis_url';
  select value into key from public.integration_secrets where name = 'ogeysiis_key';
  if url is null or key is null then return; end if;
  begin
    perform net.http_post(
      url := url,
      body := jsonb_build_object('push', oid),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-ogeysiis-key', key),
      timeout_milliseconds := 10000);
  exception when others then null;
  end;
end; $$;
revoke all on function public.push_enqueue(text, text, text) from public, anon, authenticated;

create or replace function public.push_on_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare th record;
begin
  if tg_table_name = 'campaign_updates' then
    if new.is_published and (tg_op = 'INSERT' or not old.is_published)
       and exists (select 1 from public.campaigns c where c.id = new.campaign_id and c.is_published) then
      perform public.push_enqueue('war', new.id::text, new.kind);
    end if;

  elsif tg_table_name = 'campaigns' then
    if new.is_published and new.status = 'furan' and (tg_op = 'INSERT' or not old.is_published) then
      perform public.push_enqueue('olole_cusub', new.id::text, new.country);
    end if;

  elsif tg_table_name = 'help_requests' then
    if new.status is distinct from old.status and new.status in ('la eegayaa', 'la ansixiyay', 'la diiday', 'la caawiyay')
       and exists (select 1 from public.push_watches w where w.request_id = new.id) then
      perform public.push_enqueue('codsi', new.id::text, new.status);
    end if;

  elsif tg_table_name = 'chat_messages' then
    if new.kind = 'qoraal' then
      select kind into th from public.chat_threads where id = new.thread_id;
      if th.kind in ('gaar', 'koox') or (th.kind = 'xubin' and new.sender = 'shaqaale') then
        perform public.push_enqueue('fariin', new.id::text, new.thread_id::text);
      end if;
    end if;
  end if;
  return null;
end; $$;

drop trigger if exists campaign_updates_push on public.campaign_updates;
create trigger campaign_updates_push after insert or update of is_published on public.campaign_updates
  for each row execute function public.push_on_change();
drop trigger if exists campaigns_push on public.campaigns;
create trigger campaigns_push after insert or update of is_published on public.campaigns
  for each row execute function public.push_on_change();
drop trigger if exists help_requests_push on public.help_requests;
create trigger help_requests_push after update of status on public.help_requests
  for each row execute function public.push_on_change();
drop trigger if exists chat_messages_push on public.chat_messages;
create trigger chat_messages_push after insert on public.chat_messages
  for each row execute function public.push_on_change();

-- ========================================================= reactions ==

create table if not exists public.update_reactions (
  update_id  uuid not null references public.campaign_updates (id) on delete cascade,
  voter      text not null check (voter ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  kind       text not null check (kind in ('duco', 'mahad', 'jacayl')),
  created_at timestamptz not null default now(),
  primary key (update_id, voter, kind)
);
create index if not exists update_reactions_voter_idx on public.update_reactions (voter, created_at);
alter table public.update_reactions enable row level security;   -- no policies: react() and the view only

create or replace view public.update_reaction_counts as
  select r.update_id,
         count(*) filter (where r.kind = 'duco')::int   as duco,
         count(*) filter (where r.kind = 'mahad')::int  as mahad,
         count(*) filter (where r.kind = 'jacayl')::int as jacayl
  from public.update_reactions r
  join public.campaign_updates u on u.id = r.update_id and u.is_published
  join public.campaigns c on c.id = u.campaign_id and c.is_published
  group by r.update_id;
grant select on public.update_reaction_counts to anon, authenticated;

/** Add or take back one reaction; returns the update's counts. */
create or replace function public.react(p_update uuid, p_voter text, p_kind text, p_on boolean default true)
returns table (duco int, mahad int, jacayl int)
language plpgsql
security definer
set search_path = ''
as $$
declare n int;
begin
  if p_kind not in ('duco', 'mahad', 'jacayl') then raise exception 'Nooc aan la aqoon.' using errcode = '22023'; end if;
  if coalesce(p_voter, '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Aqoonsi khaldan.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.campaign_updates u join public.campaigns c on c.id = u.campaign_id
                 where u.id = p_update and u.is_published and c.is_published) then
    raise exception 'Warkan lama helin.' using errcode = 'P0002';
  end if;
  if coalesce(p_on, true) then
    select count(*) into n from public.update_reactions r where r.voter = p_voter and r.created_at > now() - interval '1 hour';
    if n >= 120 then raise exception 'Wax yar sug.' using errcode = '54000'; end if;
    insert into public.update_reactions (update_id, voter, kind) values (p_update, p_voter, p_kind) on conflict do nothing;
  else
    delete from public.update_reactions r where r.update_id = p_update and r.voter = p_voter and r.kind = p_kind;
  end if;
  return query select coalesce(x.duco, 0), coalesce(x.mahad, 0), coalesce(x.jacayl, 0)
    from (select 1) one left join public.update_reaction_counts x on x.update_id = p_update;
end; $$;
revoke all on function public.react(uuid, text, text, boolean) from public;
grant execute on function public.react(uuid, text, text, boolean) to anon, authenticated;
