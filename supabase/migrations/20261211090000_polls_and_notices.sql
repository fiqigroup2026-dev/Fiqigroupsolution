-- =============================================================================
-- The community's voice: polls and notices.
--
--   polls        staff ask the community a question ("Which project next?",
--                "Which day suits the meeting?"); anyone votes once per
--                phone (the same anonymous id as reactions and RSVPs) and may
--                change their vote until the poll closes. The public sees
--                the question and the counts, never who voted.
--
--   notices      the community's own announcements, the way Somali groups
--                share them: a death and the funeral (geeri), a wedding
--                (aroos), a birth (dhalasho), an achievement (guul), or a
--                general notice. Anyone may send one; staff approve it before
--                it appears (like words of support). The sender's phone is
--                kept for staff only. People answer with a tap — "Alle ha u
--                naxariisto" for a death, "Hambalyo" for good news.
--
-- Both follow the branch rules: a branch officer sees and handles their own
-- country only; head office sees everything.
-- =============================================================================

/* ================================================================ polls == */
create table if not exists public.polls (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  question     text not null check (char_length(btrim(question)) between 5 and 200),
  note         text check (note is null or char_length(note) <= 500),
  options      text[] not null check (cardinality(options) between 2 and 6
                 and array_position(options, null) is null),
  closes_at    timestamptz,
  country      text references public.countries (code),
  is_published boolean not null default false,
  created_by   uuid references public.profiles (id) on delete set null
);
create index if not exists polls_country_idx on public.polls (country);
comment on table public.polls is 'Codbixinta bulshada — su’aal iyo doorashooyin; codadka waa qarsoodi';

drop trigger if exists polls_set_updated_at on public.polls;
create trigger polls_set_updated_at before update on public.polls
  for each row execute function public.set_updated_at();

create table if not exists public.poll_votes (
  poll_id    uuid not null references public.polls (id) on delete cascade,
  voter      text not null check (voter ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  choice     int not null check (choice between 0 and 5),
  created_at timestamptz not null default now(),
  primary key (poll_id, voter)
);
create index if not exists poll_votes_voter_idx on public.poll_votes (voter, created_at);

-- A branch officer's poll is for their country; who made it is stamped.
create or replace function public.poll_defaults()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.country := coalesce(new.country, public.my_branch());
    new.created_by := coalesce((select auth.uid()), new.created_by);
  else
    new.created_by := old.created_by;
    -- the choices are fixed once anyone has voted (counts would no longer match)
    if new.options is distinct from old.options and exists (select 1 from public.poll_votes v where v.poll_id = old.id) then
      raise exception 'Doorashooyinka lama beddeli karo marka cod la bixiyay' using errcode = '23514';
    end if;
  end if;
  return new;
end; $$;
revoke execute on function public.poll_defaults() from public, anon, authenticated;
drop trigger if exists polls_defaults on public.polls;
create trigger polls_defaults before insert or update on public.polls
  for each row execute function public.poll_defaults();

alter table public.polls enable row level security;
alter table public.poll_votes enable row level security;   -- no policies: only vote() touches it

drop policy if exists "staff read polls" on public.polls;
create policy "staff read polls" on public.polls for select to authenticated
  using (public.has_role('maamule', 'xisaabiye', 'guddi'));
drop policy if exists "staff add polls" on public.polls;
create policy "staff add polls" on public.polls for insert to authenticated
  with check (public.has_role('maamule', 'guddi'));
drop policy if exists "staff edit polls" on public.polls;
create policy "staff edit polls" on public.polls for update to authenticated
  using (public.has_role('maamule', 'guddi')) with check (public.has_role('maamule', 'guddi'));
drop policy if exists "maamule removes polls" on public.polls;
create policy "maamule removes polls" on public.polls for delete to authenticated
  using (public.has_role('maamule'));
drop policy if exists "branch scope" on public.polls;
create policy "branch scope" on public.polls as restrictive for all to authenticated
  using ((select public.my_branch()) is null or country = (select public.my_branch()))
  with check ((select public.my_branch()) is null or country = (select public.my_branch()));
drop policy if exists "2fa insert polls" on public.polls;
create policy "2fa insert polls" on public.polls as restrictive for insert to authenticated with check (public.mfa_ok());
drop policy if exists "2fa update polls" on public.polls;
create policy "2fa update polls" on public.polls as restrictive for update to authenticated using (public.mfa_ok()) with check (public.mfa_ok());
drop policy if exists "2fa delete polls" on public.polls;
create policy "2fa delete polls" on public.polls as restrictive for delete to authenticated using (public.mfa_ok());

/** Votes per choice, in the order of the choices (zeros included). */
create or replace function public.poll_counts(p_poll uuid)
returns int[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(coalesce(c.n, 0) order by o.i), '{}')
  from public.polls p
  cross join lateral generate_subscripts(p.options, 1) as o(i)
  left join (select v.choice, count(*)::int as n from public.poll_votes v where v.poll_id = p_poll group by v.choice) c
    on c.choice = o.i - 1
  where p.id = p_poll
$$;
revoke all on function public.poll_counts(uuid) from public;
grant execute on function public.poll_counts(uuid) to anon, authenticated;

drop view if exists public.polls_public;
create view public.polls_public as
select p.id, p.question, p.note, p.options, p.closes_at, p.country, p.created_at,
       public.poll_counts(p.id) as counts,
       (select count(*)::int from public.poll_votes v where v.poll_id = p.id) as total,
       (p.closes_at is not null and p.closes_at <= now()) as closed
from public.polls p
where p.is_published;
comment on view public.polls_public is 'Codbixinnada la daabacay iyo tirada codadka — cidda codeysay lama muujiyo';
grant select on public.polls_public to anon, authenticated;

/** Vote (or change or take back a vote with p_choice null). Returns the counts. */
create or replace function public.vote(p_poll uuid, p_voter text, p_choice int)
returns int[] language plpgsql security definer set search_path = '' as $$
declare p public.polls; n int;
begin
  if coalesce(p_voter, '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Aqoonsi khaldan.' using errcode = '22023';
  end if;
  select * into p from public.polls where id = p_poll and is_published;
  if p.id is null then raise exception 'Codbixintan lama helin.' using errcode = 'P0002'; end if;
  if p.closes_at is not null and p.closes_at <= now() then
    raise exception 'Codbixintan waa la xiray.' using errcode = '22023';
  end if;
  if p_choice is null then
    delete from public.poll_votes v where v.poll_id = p_poll and v.voter = p_voter;
  else
    if p_choice < 0 or p_choice >= cardinality(p.options) then
      raise exception 'Doorasho khaldan.' using errcode = '22023';
    end if;
    select count(*) into n from public.poll_votes v where v.voter = p_voter and v.created_at > now() - interval '1 hour';
    if n >= 60 then raise exception 'Wax yar sug.' using errcode = '54000'; end if;
    insert into public.poll_votes (poll_id, voter, choice) values (p_poll, p_voter, p_choice)
    on conflict (poll_id, voter) do update set choice = excluded.choice, created_at = now();
  end if;
  return public.poll_counts(p_poll);
end; $$;
revoke all on function public.vote(uuid, text, int) from public;
grant execute on function public.vote(uuid, text, int) to anon, authenticated;

/* ============================================================== notices == */
create table if not exists public.notices (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  kind         text not null check (kind in ('geeri', 'aroos', 'dhalasho', 'guul', 'ogeysiis')),
  title        text not null check (char_length(btrim(title)) between 3 and 140),
  body         text check (body is null or char_length(body) <= 1500),
  name         text not null check (char_length(btrim(name)) between 2 and 80),
  contact      text not null check (char_length(btrim(contact)) between 5 and 32),
  country      text references public.countries (code),
  status       text not null default 'sugaya' check (status in ('sugaya', 'la ansixiyay', 'la diiday')),
  moderated_by uuid references public.profiles (id) on delete set null,
  moderated_at timestamptz
);
create index if not exists notices_status_idx on public.notices (status, created_at desc);
create index if not exists notices_country_idx on public.notices (country);
create index if not exists notices_moderated_idx on public.notices (moderated_by);
comment on table public.notices is 'Ogeysiisyada bulshada (geeri, aroos, dhalasho, guul) — waa la eegaa ka hor intaan la muujin; taleefanka waxaa arka shaqaalaha oo keliya';

drop trigger if exists notices_moderation on public.notices;
create trigger notices_moderation before update on public.notices
  for each row execute function public.stamp_moderation();

create table if not exists public.notice_reactions (
  notice_id  uuid not null references public.notices (id) on delete cascade,
  voter      text not null check (voter ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  created_at timestamptz not null default now(),
  primary key (notice_id, voter)
);
create index if not exists notice_reactions_voter_idx on public.notice_reactions (voter, created_at);

alter table public.notices enable row level security;
alter table public.notice_reactions enable row level security;   -- only notice_react() touches it

drop policy if exists "staff read notices" on public.notices;
create policy "staff read notices" on public.notices for select to authenticated
  using (public.has_role('maamule', 'xisaabiye', 'guddi'));
drop policy if exists "staff moderate notices" on public.notices;
create policy "staff moderate notices" on public.notices for update to authenticated
  using (public.has_role('maamule', 'xisaabiye', 'guddi')) with check (public.has_role('maamule', 'xisaabiye', 'guddi'));
drop policy if exists "maamule deletes notices" on public.notices;
create policy "maamule deletes notices" on public.notices for delete to authenticated
  using (public.has_role('maamule'));
drop policy if exists "branch scope" on public.notices;
create policy "branch scope" on public.notices as restrictive for all to authenticated
  using ((select public.my_branch()) is null or country = (select public.my_branch()))
  with check ((select public.my_branch()) is null or country = (select public.my_branch()));

/** Anyone may send a notice; it waits for a member of staff. */
create or replace function public.submit_notice(
  p_kind text, p_title text, p_body text, p_name text, p_contact text, p_country text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare n int; id uuid; c text;
begin
  select count(*) into n from public.notices where created_at > now() - interval '10 minutes';
  if n >= 15 then raise exception 'Ogeysiisyo badan ayaa hadda yimid. Fadlan isku day dhowr daqiiqo kadib.' using errcode = '54000'; end if;
  c := (select code from public.countries where code = upper(nullif(btrim(p_country), '')));
  insert into public.notices (kind, title, body, name, contact, country)
  values (p_kind, btrim(p_title), nullif(btrim(p_body), ''), btrim(p_name), btrim(p_contact), c)
  returning notices.id into id;
  return id;
end; $$;
revoke all on function public.submit_notice(text, text, text, text, text, text) from public;
grant execute on function public.submit_notice(text, text, text, text, text, text) to anon, authenticated;

drop view if exists public.notices_public;
create view public.notices_public as
select n.id, n.kind, n.title, n.body, n.name, n.country, n.created_at,
       (select count(*)::int from public.notice_reactions r where r.notice_id = n.id) as reactions
from public.notices n
where n.status = 'la ansixiyay';
comment on view public.notices_public is 'Ogeysiisyada la ansixiyay — taleefanka lama muujiyo';
grant select on public.notices_public to anon, authenticated;

/** "Alle ha u naxariisto" / "Hambalyo": one tap per phone, again to take it back. Returns the total. */
create or replace function public.notice_react(p_notice uuid, p_voter text, p_on boolean default true)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if coalesce(p_voter, '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Aqoonsi khaldan.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.notices where id = p_notice and status = 'la ansixiyay') then
    raise exception 'Ogeysiiskan lama helin.' using errcode = 'P0002';
  end if;
  if coalesce(p_on, true) then
    select count(*) into n from public.notice_reactions r where r.voter = p_voter and r.created_at > now() - interval '1 hour';
    if n >= 120 then raise exception 'Wax yar sug.' using errcode = '54000'; end if;
    insert into public.notice_reactions (notice_id, voter) values (p_notice, p_voter) on conflict do nothing;
  else
    delete from public.notice_reactions r where r.notice_id = p_notice and r.voter = p_voter;
  end if;
  return (select count(*)::int from public.notice_reactions r where r.notice_id = p_notice);
end; $$;
revoke all on function public.notice_react(uuid, text, boolean) from public;
grant execute on function public.notice_react(uuid, text, boolean) to anon, authenticated;
