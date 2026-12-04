-- Two people to grant power: the roles that move money or manage people
-- (maamule, xisaabiye) are granted only when a second administrator agrees —
-- the same two-person rule the organisation already uses for expenses and
-- proofs of work.
--
-- maamul-isticmaale turns "make X a treasurer" into a role_requests row when
-- another administrator who could approve it exists (head office, or the same
-- branch); that administrator — never the one who asked — approves or
-- declines it. An organisation with a single administrator can still grant
-- (there is nobody to ask); the activity log says so.
--
-- Enforced here too: a signed-in user can't grant those roles by writing to
-- profiles directly — only the server (service role) can, after the check.

create table if not exists public.role_requests (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  role         public.user_role not null,
  branch       text references public.countries (code),
  requested_by uuid references public.profiles (id) on delete set null,
  status       text not null default 'sugaya' check (status in ('sugaya', 'la ansixiyay', 'la diiday', 'la joojiyay')),
  decided_by   uuid references public.profiles (id) on delete set null,
  decided_at   timestamptz,
  note         text check (note is null or char_length(note) <= 300)
);
create unique index if not exists role_requests_one_open on public.role_requests (user_id) where status = 'sugaya';
comment on table public.role_requests is 'Codsiyada doorarka awoodda leh (maamule, xisaabiye) — maamule labaad ayaa ansixiya';

alter table public.role_requests enable row level security;
drop policy if exists "maamule reads role requests" on public.role_requests;
create policy "maamule reads role requests" on public.role_requests for select to authenticated
  using (public.has_role('maamule'));
drop policy if exists "branch scope" on public.role_requests;
create policy "branch scope" on public.role_requests as restrictive for all to authenticated
  using ((select public.my_branch()) is null or branch = (select public.my_branch()))
  with check ((select public.my_branch()) is null or branch = (select public.my_branch()));
-- no insert/update/delete policies: requests are written by maamul-isticmaale only

create or replace function public.guard_profile_privileges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me   uuid := (select auth.uid());
  mine text;
begin
  if me is not null then
    if (new.role is distinct from old.role or new.is_active is distinct from old.is_active)
       and not public.has_role('maamule') then
      raise exception 'Doorka iyo xaaladda waxaa bedeli kara maamulaha oo keliya'
        using errcode = '42501';
    end if;

    -- Money and people roles need a second administrator: only the server grants them.
    if new.role is distinct from old.role and new.role in ('maamule', 'xisaabiye') then
      raise exception 'Doorkan waxaa lagu bixiyaa ansixinta maamule labaad (Portal → Isticmaalayaasha).'
        using errcode = '42501';
    end if;

    mine := public.my_branch();
    if new.branch is distinct from old.branch
       and not (public.has_role('maamule') and mine is null)
       -- a member (no staff role) may say which country they live in
       and not (new.id = me and old.role = 'xubin' and new.role = 'xubin') then
      raise exception 'Laanta qofka waxaa bedeli kara maamulaha guud (xafiiska dhexe) oo keliya'
        using errcode = '42501';
    end if;

    -- A branch administrator manages only the people of their branch.
    if mine is not null and new.id <> me and old.branch is distinct from mine then
      raise exception 'Qofkani kama tirsana laantaada.' using errcode = '42501';
    end if;
  end if;
  new.updated_at = now();
  return new;
end;
$$;
