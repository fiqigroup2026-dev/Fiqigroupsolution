-- =============================================================================
-- Clips on campaign news.
--
-- A short video says more than a photo: the water coming out of the new well,
-- the food being handed out. Staff can now add up to three clips to a
-- progress update or a proof of completed work, next to the photos.
--
--   olole-muuqaal   PUBLIC bucket for the clips (read by anyone, like the
--                   photos), written by maamule / xisaabiye, deleted by
--                   maamule. 50 MB per clip — about a minute and a half of
--                   phone video.
--   videos          the clip paths on campaign_updates (at most 3).
--
-- Changing the clips of a confirmed proof voids the confirmation, exactly as
-- changing its photos or text does, and the public view now shows them.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('olole-muuqaal', 'olole-muuqaal', true, 52428800,
        array['video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "staff may upload campaign clips" on storage.objects;
create policy "staff may upload campaign clips"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'olole-muuqaal' and public.has_role('maamule', 'xisaabiye'));

drop policy if exists "maamule may delete campaign clips" on storage.objects;
create policy "maamule may delete campaign clips"
  on storage.objects for delete to authenticated
  using (bucket_id = 'olole-muuqaal' and public.has_role('maamule'));

-- ------------------------------------------------------------------ column --
alter table public.campaign_updates
  add column if not exists videos text[] not null default '{}';

alter table public.campaign_updates drop constraint if exists campaign_updates_videos_max;
alter table public.campaign_updates
  add constraint campaign_updates_videos_max check (cardinality(videos) <= 3);

comment on column public.campaign_updates.videos is
  'Muuqaallo gaagaaban (olole-muuqaal bucket) — ugu badnaan 3';

-- ------------------------------------------------------------------- guard --
-- Same rules as before; the clips now count as content too.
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
      or new.happened_on is distinct from old.happened_on
      or new.location is distinct from old.location or new.kind is distinct from old.kind
      or new.campaign_id is distinct from old.campaign_id) then
      new.confirmed_by := null;
      new.confirmed_at := null;
      -- an unconfirmed proof goes back to draft until someone re-confirms it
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

-- ------------------------------------------------------------- public view --
-- Same columns as before, in the same order, with the clips added at the end.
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
    u.videos
   FROM public.campaign_updates u
     JOIN public.campaigns ca ON ca.id = u.campaign_id
     LEFT JOIN public.profiles au ON au.id = u.created_by
     LEFT JOIN public.profiles cf ON cf.id = u.confirmed_by
  WHERE u.is_published AND ca.is_published;

grant select on public.campaign_updates_public to anon, authenticated;
