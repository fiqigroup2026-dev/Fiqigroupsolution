-- =============================================================================
-- Closing the gaps found in the benchmark (GoFundMe, LaunchGood, charity: water).
--
-- 1. Personal fundraisers get an owner experience
--      owner_id               who made the page (when they were signed in)
--      my_fundraisers()       the owner's pages, waiting or live, with totals
--      my_fundraiser_gifts()  who gave through the page (anonymous stays so)
--      fundraiser_updates     thank-yous and news the owner posts on the page
--      notifications          "your page is approved", "someone gave through
--                             your page" — to the owner's phones
--
-- 2. Replies under news (update_comments)
--      signed-in people reply in their own name; staff can hide a reply;
--      people delete their own. Shown through update_comments_public.
--
-- 3. Proof with GPS (charity: water's strongest trust feature)
--      campaign_updates.latitude / longitude — set when staff post from the
--      field; changing them voids a confirmed proof like any other edit.
-- =============================================================================

/* ============================================================ 1. owners == */
alter table public.fundraisers
  add column if not exists owner_id uuid references public.profiles (id) on delete set null;
create index if not exists fundraisers_owner_idx on public.fundraisers (owner_id);

drop policy if exists "owners read their pages" on public.fundraisers;
create policy "owners read their pages" on public.fundraisers for select to authenticated
  using (owner_id = (select auth.uid()));

-- Same as before, and the signed-in person becomes the owner.
create or replace function public.submit_fundraiser(
  p_campaign_slug text, p_display_name text, p_title text, p_story text, p_goal numeric, p_phone text)
returns text language plpgsql security definer set search_path = '' as $$
declare cid uuid; base text; s text; i int := 1; n int;
begin
  select id into cid from public.campaigns where slug = p_campaign_slug and is_published and status = 'furan';
  if cid is null then raise exception 'Ololahan lama helin ama waa xiran yahay' using errcode = '22023'; end if;
  select count(*) into n from public.fundraisers where created_at > now() - interval '10 minutes';
  if n >= 10 then raise exception 'Codsiyo badan ayaa hadda yimid. Fadlan isku day dhowr daqiiqo kadib.' using errcode = '54000'; end if;
  base := trim(both '-' from regexp_replace(lower(coalesce(p_display_name, '')), '[^a-z0-9]+', '-', 'g'));
  if char_length(base) < 3 then base := 'bixiye'; end if;
  base := left(base, 32);
  s := base;
  while exists (select 1 from public.fundraisers where campaign_id = cid and slug = s) loop
    i := i + 1; s := base || '-' || i;
  end loop;
  insert into public.fundraisers (campaign_id, slug, display_name, title, story, goal, owner_phone, owner_id)
  values (cid, s, btrim(p_display_name), btrim(p_title), nullif(btrim(p_story), ''), p_goal, btrim(p_phone), (select auth.uid()));
  return s;
end; $$;
revoke all on function public.submit_fundraiser(text, text, text, text, numeric, text) from public;
grant execute on function public.submit_fundraiser(text, text, text, text, numeric, text) to anon, authenticated;

/** The signed-in person's pages, with how they are doing. */
create or replace function public.my_fundraisers()
returns table (id uuid, campaign_slug text, campaign_title text, slug text, title text, status text,
               goal numeric, raised numeric, givers bigint, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select f.id, ca.slug, ca.title, f.slug, f.title, f.status, f.goal,
         coalesce(sum(c.amount) filter (where c.status = 'la helay'), 0),
         count(c.id) filter (where c.status = 'la helay'),
         f.created_at
  from public.fundraisers f
  join public.campaigns ca on ca.id = f.campaign_id
  left join public.contributions c on c.fundraiser_id = f.id
  where f.owner_id = (select auth.uid())
  group by f.id, ca.slug, ca.title
  order by f.created_at desc
$$;
revoke all on function public.my_fundraisers() from public;
grant execute on function public.my_fundraisers() to authenticated;

/** Who gave through one of my pages — the same names the public list shows. */
create or replace function public.my_fundraiser_gifts(p_fundraiser uuid)
returns table (display_name text, amount numeric, currency text, received_on date, dedication_kind text, dedication_name text)
language sql stable security definer set search_path = '' as $$
  select case when c.is_anonymous then 'Qof qarsoodi ah' else c.donor_name end,
         c.amount, c.currency, c.received_on, c.dedication_kind, c.dedication_name
  from public.contributions c
  join public.fundraisers f on f.id = c.fundraiser_id
  where f.id = p_fundraiser and f.owner_id = (select auth.uid()) and c.status = 'la helay'
  order by c.received_on desc, c.created_at desc
  limit 500
$$;
revoke all on function public.my_fundraiser_gifts(uuid) from public;
grant execute on function public.my_fundraiser_gifts(uuid) to authenticated;

-- Thank-yous and news from the page's owner.
create table if not exists public.fundraiser_updates (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  fundraiser_id uuid not null references public.fundraisers (id) on delete cascade,
  body          text not null check (char_length(btrim(body)) between 2 and 1000),
  author        uuid references public.profiles (id) on delete set null,
  hidden        boolean not null default false
);
create index if not exists fundraiser_updates_fr_idx on public.fundraiser_updates (fundraiser_id, created_at desc);
create index if not exists fundraiser_updates_author_idx on public.fundraiser_updates (author);
alter table public.fundraiser_updates enable row level security;

create or replace function public.fundraiser_update_defaults()
returns trigger language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  new.author := (select auth.uid());
  if new.author is null or not exists (select 1 from public.fundraisers f
       where f.id = new.fundraiser_id and f.owner_id = new.author and f.status = 'la ansixiyay') then
    raise exception 'Boggaaga oo la ansixiyay ayaad keliya wax ku qori kartaa' using errcode = '42501';
  end if;
  select count(*) into n from public.fundraiser_updates u where u.author = new.author and u.created_at > now() - interval '1 day';
  if n >= 20 then raise exception 'Wax yar sug.' using errcode = '54000'; end if;
  new.hidden := false;
  return new;
end; $$;
revoke execute on function public.fundraiser_update_defaults() from public, anon, authenticated;
drop trigger if exists fundraiser_updates_defaults on public.fundraiser_updates;
create trigger fundraiser_updates_defaults before insert on public.fundraiser_updates
  for each row execute function public.fundraiser_update_defaults();

drop policy if exists "owners post on their page" on public.fundraiser_updates;
create policy "owners post on their page" on public.fundraiser_updates for insert to authenticated
  with check (true);   -- the trigger checks ownership and approval
drop policy if exists "owners and staff read" on public.fundraiser_updates;
create policy "owners and staff read" on public.fundraiser_updates for select to authenticated
  using (author = (select auth.uid()) or public.has_role('maamule', 'xisaabiye', 'guddi'));
drop policy if exists "owners delete theirs" on public.fundraiser_updates;
create policy "owners delete theirs" on public.fundraiser_updates for delete to authenticated
  using (author = (select auth.uid()) or public.has_role('maamule'));
drop policy if exists "staff hide" on public.fundraiser_updates;
create policy "staff hide" on public.fundraiser_updates for update to authenticated
  using (public.has_role('maamule', 'xisaabiye', 'guddi')) with check (public.has_role('maamule', 'xisaabiye', 'guddi'));

drop view if exists public.fundraiser_updates_public;
create view public.fundraiser_updates_public as
select u.id, u.fundraiser_id, f.slug as fundraiser_slug, ca.slug as campaign_slug, u.body, u.created_at
from public.fundraiser_updates u
join public.fundraisers f on f.id = u.fundraiser_id
join public.campaigns ca on ca.id = f.campaign_id
where not u.hidden and f.status = 'la ansixiyay' and ca.is_published;
grant select on public.fundraiser_updates_public to anon, authenticated;

/* ======================================================== 2. replies == */
create table if not exists public.update_comments (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  update_id   uuid not null references public.campaign_updates (id) on delete cascade,
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  body        text not null check (char_length(btrim(body)) between 1 and 500),
  hidden      boolean not null default false,
  hidden_by   uuid references public.profiles (id) on delete set null
);
create index if not exists update_comments_update_idx on public.update_comments (update_id, created_at);
create index if not exists update_comments_profile_idx on public.update_comments (profile_id, created_at);
create index if not exists update_comments_hidden_by_idx on public.update_comments (hidden_by);
alter table public.update_comments enable row level security;

create or replace function public.comment_defaults()
returns trigger language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); n int; nm text;
begin
  if tg_op = 'INSERT' then
    if me is null then raise exception 'Soo gal si aad uga jawaabto' using errcode = '42501'; end if;
    if not exists (select 1 from public.campaign_updates u join public.campaigns c on c.id = u.campaign_id
                   where u.id = new.update_id and u.is_published and c.is_published) then
      raise exception 'Warkan lama helin.' using errcode = 'P0002';
    end if;
    select count(*) into n from public.update_comments c where c.profile_id = me and c.created_at > now() - interval '1 hour';
    if n >= 30 then raise exception 'Wax yar sug.' using errcode = '54000'; end if;
    select full_name into nm from public.profiles where id = me;
    new.profile_id := me;
    new.name := left(coalesce(nullif(btrim(nm), ''), 'Xubin'), 80);
    new.hidden := false;
    new.hidden_by := null;
  else
    -- only "hidden" may change, and only by staff (the policy); stamp who did it
    new.update_id := old.update_id; new.profile_id := old.profile_id; new.name := old.name;
    new.body := old.body; new.created_at := old.created_at;
    if new.hidden is distinct from old.hidden then new.hidden_by := case when new.hidden then me else null end; end if;
  end if;
  return new;
end; $$;
revoke execute on function public.comment_defaults() from public, anon, authenticated;
drop trigger if exists update_comments_defaults on public.update_comments;
create trigger update_comments_defaults before insert or update on public.update_comments
  for each row execute function public.comment_defaults();

drop policy if exists "members reply" on public.update_comments;
create policy "members reply" on public.update_comments for insert to authenticated
  with check (true);   -- the trigger sets the author and checks the update
drop policy if exists "own and staff read" on public.update_comments;
create policy "own and staff read" on public.update_comments for select to authenticated
  using (profile_id = (select auth.uid()) or public.has_role('maamule', 'xisaabiye', 'guddi'));
drop policy if exists "staff hide replies" on public.update_comments;
create policy "staff hide replies" on public.update_comments for update to authenticated
  using (public.has_role('maamule', 'xisaabiye', 'guddi')) with check (public.has_role('maamule', 'xisaabiye', 'guddi'));
drop policy if exists "own or maamule delete" on public.update_comments;
create policy "own or maamule delete" on public.update_comments for delete to authenticated
  using (profile_id = (select auth.uid()) or public.has_role('maamule'));

drop view if exists public.update_comments_public;
create view public.update_comments_public as
select c.id, c.update_id, c.name, c.body, c.created_at, (c.profile_id = (select auth.uid())) as mine
from public.update_comments c
join public.campaign_updates u on u.id = c.update_id
join public.campaigns ca on ca.id = u.campaign_id
where not c.hidden and u.is_published and ca.is_published;
grant select on public.update_comments_public to anon, authenticated;

/* ============================================================ 3. GPS == */
alter table public.campaign_updates
  add column if not exists latitude  double precision check (latitude  between  -90 and  90),
  add column if not exists longitude double precision check (longitude between -180 and 180);
alter table public.campaign_updates drop constraint if exists campaign_updates_gps_pair;
alter table public.campaign_updates add constraint campaign_updates_gps_pair
  check ((latitude is null) = (longitude is null));

create or replace function public.guard_campaign_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(me, new.created_by);
    new.confirmed_by := null;
    new.confirmed_at := null;
  else
    new.created_by := old.created_by;

    -- Changing the content of a confirmed post voids the confirmation.
    if old.confirmed_by is not null and (
         new.title is distinct from old.title or new.body is distinct from old.body
      or new.photos is distinct from old.photos or new.videos is distinct from old.videos
      or new.latitude is distinct from old.latitude or new.longitude is distinct from old.longitude
      or new.happened_on is distinct from old.happened_on
      or new.location is distinct from old.location or new.kind is distinct from old.kind
      or new.campaign_id is distinct from old.campaign_id) then
      new.confirmed_by := null;
      new.confirmed_at := null;
      if new.kind = 'dhammays' then new.is_published := false; end if;
    end if;

    if new.confirmed_by is distinct from old.confirmed_by and new.confirmed_by is not null then
      if me is null or new.confirmed_by <> me then
        raise exception 'Xaqiijinta waxaa sameyn kara qofka xaqiijinaya oo keliya' using errcode = '42501';
      end if;
      if me = old.created_by then
        raise exception 'Qofka qoray ma xaqiijin karo — xubin kale ayaa xaqiijinaysa' using errcode = '42501';
      end if;
      if not public.has_role('maamule', 'guddi') then
        raise exception 'Guddiga ama maamulaha ayaa xaqiijin kara' using errcode = '42501';
      end if;
      new.confirmed_at := now();
    end if;
  end if;

  if new.kind = 'dhammays' and new.is_published and new.confirmed_by is null then
    raise exception 'Caddaynta shaqada la dhammeeyay waa in xubin kale xaqiijiso ka hor intaan la daabicin'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace view public.campaign_updates_public as
 SELECT u.id,
    u.campaign_id,
    ca.slug AS campaign_slug,
    ca.title AS campaign_title,
    u.kind,
    u.title,
    u.body,
    u.photos,
    u.happened_on,
    u.location,
    au.full_name AS author_name,
    cf.full_name AS confirmed_by_name,
    u.confirmed_at,
    u.created_at,
    ca.country,
    u.videos,
    u.latitude,
    u.longitude,
    (select count(*)::int from public.update_comments c where c.update_id = u.id and not c.hidden) AS replies
   FROM public.campaign_updates u
     JOIN public.campaigns ca ON ca.id = u.campaign_id
     LEFT JOIN public.profiles au ON au.id = u.created_by
     LEFT JOIN public.profiles cf ON cf.id = u.confirmed_by
  WHERE u.is_published AND ca.is_published;
grant select on public.campaign_updates_public to anon, authenticated;

/* ================================================ 4. owner notifications == */
alter table public.push_outbox drop constraint if exists push_outbox_event_check;
alter table public.push_outbox add constraint push_outbox_event_check
  check (event in ('war', 'olole_cusub', 'codsi', 'fariin', 'munaasabad', 'codbixin', 'ogeysiis_bulsho', 'ururiye'));

create or replace function public.push_on_fundraiser()
returns trigger language plpgsql security definer set search_path = '' as $$
declare fid uuid;
begin
  if tg_table_name = 'fundraisers' then
    if new.owner_id is not null and new.status = 'la ansixiyay' and old.status is distinct from 'la ansixiyay' then
      perform public.push_enqueue('ururiye', new.id::text, 'ansixin');
    end if;
  else
    fid := new.fundraiser_id;
    if fid is not null and new.status = 'la helay' and (tg_op = 'INSERT' or old.status is distinct from 'la helay')
       and exists (select 1 from public.fundraisers f where f.id = fid and f.owner_id is not null) then
      perform public.push_enqueue('ururiye', fid::text, 'deeq:' || new.amount::text);
    end if;
  end if;
  return null;
end; $$;
revoke execute on function public.push_on_fundraiser() from public, anon, authenticated;
drop trigger if exists fundraisers_push on public.fundraisers;
create trigger fundraisers_push after update of status on public.fundraisers
  for each row execute function public.push_on_fundraiser();
drop trigger if exists contributions_fundraiser_push on public.contributions;
create trigger contributions_fundraiser_push after insert or update of status on public.contributions
  for each row execute function public.push_on_fundraiser();
