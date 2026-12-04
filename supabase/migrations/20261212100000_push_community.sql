-- =============================================================================
-- Tell people about the community's voice: a notification when a poll is
-- published and when a community notice is approved.
--
--   codbixin          a published poll  → phones in its country (every phone
--                     for a head-office poll) that keep "olole_cusub" on
--   ogeysiis_bulsho   an approved notice (a passing, a wedding, a birth, an
--                     achievement) → phones in its country, same switch
--
-- "olole_cusub" is the existing "new in your country" switch (new projects
-- and events use it too), so people already control it in Aniga →
-- Ogeysiisyada. The ogeysiis function composes and sends the message.
-- =============================================================================

alter table public.push_outbox drop constraint if exists push_outbox_event_check;
alter table public.push_outbox add constraint push_outbox_event_check
  check (event in ('war', 'olole_cusub', 'codsi', 'fariin', 'munaasabad', 'codbixin', 'ogeysiis_bulsho'));

create or replace function public.push_on_community()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'polls' then
    if new.is_published and (tg_op = 'INSERT' or not old.is_published)
       and (new.closes_at is null or new.closes_at > now()) then
      perform public.push_enqueue('codbixin', new.id::text, new.country);
    end if;
  elsif tg_table_name = 'notices' then
    if new.status = 'la ansixiyay' and (tg_op = 'INSERT' or old.status is distinct from 'la ansixiyay') then
      perform public.push_enqueue('ogeysiis_bulsho', new.id::text, new.country);
    end if;
  end if;
  return null;
end; $$;
revoke execute on function public.push_on_community() from public, anon, authenticated;

drop trigger if exists polls_push on public.polls;
create trigger polls_push after insert or update of is_published on public.polls
  for each row execute function public.push_on_community();

drop trigger if exists notices_push on public.notices;
create trigger notices_push after insert or update of status on public.notices
  for each row execute function public.push_on_community();
