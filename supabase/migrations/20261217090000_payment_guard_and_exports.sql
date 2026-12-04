-- =====================================================================
-- Two people to change where the money goes, and a record of every export
--
-- 1. The numbers the public pays into are the most valuable thing an
--    attacker (or a stolen session) could change: one edit, and gifts go
--    to someone else's wallet. That means EVC Plus, Zaad, Sahal, eDahab,
--    hawala and bank (org_settings), and each country's payment methods
--    (countries.payment_methods).
--
--    They now change only through a request that a second administrator
--    approves: the same two-person rule as granting powerful roles.
--
--    - Every administrator is emailed, the one who asked included; if it
--      wasn't them, they know at once.
--    - The public keeps seeing the old numbers until it is approved.
--    - An organisation with a single administrator can still change them
--      (there is nobody to ask); the email and the activity log say so.
--
--    The database enforces it: a signed-in user can no longer write these
--    fields directly, whatever the page does. The server (service role)
--    still can.
--
-- 2. log_export(): staff exports (CSV lists, the full backup) go into the
--    activity log (who, what, how many rows) before the file is made.
-- =====================================================================

/* --------------------------------------------- 1. payment detail changes */

create table if not exists public.payment_change_requests (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  target       text not null check (target = 'org' or target ~ '^[A-Z]{2}$'),  -- 'org' = head office's numbers, or a country
  changes      jsonb not null check (jsonb_typeof(changes) = 'object'),         -- the new values, by field
  before       jsonb not null check (jsonb_typeof(before) = 'object'),          -- the values when it was asked
  requested_by uuid references public.profiles (id) on delete set null,
  status       text not null default 'sugaya' check (status in ('sugaya', 'la ansixiyay', 'la diiday', 'la joojiyay')),
  decided_by   uuid references public.profiles (id) on delete set null,
  decided_at   timestamptz,
  note         text check (note is null or char_length(note) <= 300)
);
create unique index if not exists payment_change_one_open on public.payment_change_requests (target) where status = 'sugaya';
comment on table public.payment_change_requests is
  'Codsiyada beddelka lambarrada lacag-bixinta — maamule labaad ayaa ansixiya; dadweynuhu waxay arkaan kuwii hore ilaa la ansixiyo';

alter table public.payment_change_requests enable row level security;
revoke all on public.payment_change_requests from anon, authenticated;
grant select on public.payment_change_requests to authenticated;
drop policy if exists "maamule reads payment change requests" on public.payment_change_requests;
create policy "maamule reads payment change requests" on public.payment_change_requests
  for select to authenticated
  using (public.has_role('maamule') and ((select public.my_branch()) is null or target = (select public.my_branch())));
-- no insert/update/delete policies: written only by the functions below

-- The badge in the portal's inbox follows within seconds (live updates).
drop trigger if exists payment_change_requests_live on public.payment_change_requests;
create trigger payment_change_requests_live after insert or update or delete on public.payment_change_requests
  for each statement execute function public.bump_live('staff');

/** "Xafiiska dhexe: EVC Plus, Zaad" — the line the activity log and the emails use. */
create or replace function public.payment_change_line(p_target text, p_changes jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select (case when p_target = 'org' then 'Xafiiska dhexe' else p_target end) || ': ' ||
         coalesce((select string_agg(case k
                     when 'evc_number' then 'EVC Plus' when 'zaad_number' then 'Zaad' when 'sahal_number' then 'Sahal'
                     when 'edahab_number' then 'eDahab' when 'hawala_details' then 'Hawaala' when 'bank_details' then 'Bangi'
                     when 'payment_methods' then 'hababka lacag-bixinta' else k end, ', ' order by k)
                   from jsonb_object_keys(p_changes) k), '—');
$$;

-- Signed-in users can't write the payment fields; an approved request (the
-- flag below, set only inside apply_payment_change) and the server can.
create or replace function public.guard_payment_details()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or current_setting('fiqi.payment_ok', true) = 'y' then
    return new;
  end if;
  if tg_table_name = 'org_settings' then
    if new.evc_number is distinct from old.evc_number or new.zaad_number is distinct from old.zaad_number
       or new.sahal_number is distinct from old.sahal_number or new.edahab_number is distinct from old.edahab_number
       or new.hawala_details is distinct from old.hawala_details or new.bank_details is distinct from old.bank_details then
      raise exception 'Lambarrada lacag-bixinta waxaa lagu beddelaa codsi uu maamule kale ansixiyo (Dejinta → Lacag-bixinta).'
        using errcode = '42501';
    end if;
  elsif tg_op = 'INSERT' then
    if jsonb_array_length(coalesce(new.payment_methods, '[]'::jsonb)) > 0 then
      raise exception 'Ku dar dalka marka hore; hababka lacag-bixinta waxaa lagu daraa codsi uu maamule kale ansixiyo.'
        using errcode = '42501';
    end if;
  elsif new.payment_methods is distinct from old.payment_methods then
    raise exception 'Hababka lacag-bixinta waxaa lagu beddelaa codsi uu maamule kale ansixiyo.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_payment_details() from public, anon, authenticated;

drop trigger if exists org_settings_guard_payment on public.org_settings;
create trigger org_settings_guard_payment before update on public.org_settings
  for each row execute function public.guard_payment_details();
drop trigger if exists countries_guard_payment on public.countries;
create trigger countries_guard_payment before insert or update on public.countries
  for each row execute function public.guard_payment_details();

/** Writes an approved change. Internal: callable only from the functions below. */
create or replace function public.apply_payment_change(p_target text, p_changes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('fiqi.payment_ok', 'y', true);
  if p_target = 'org' then
    update public.org_settings s set
      evc_number     = case when p_changes ? 'evc_number'     then p_changes ->> 'evc_number'     else s.evc_number end,
      zaad_number    = case when p_changes ? 'zaad_number'    then p_changes ->> 'zaad_number'    else s.zaad_number end,
      sahal_number   = case when p_changes ? 'sahal_number'   then p_changes ->> 'sahal_number'   else s.sahal_number end,
      edahab_number  = case when p_changes ? 'edahab_number'  then p_changes ->> 'edahab_number'  else s.edahab_number end,
      hawala_details = case when p_changes ? 'hawala_details' then p_changes ->> 'hawala_details' else s.hawala_details end,
      bank_details   = case when p_changes ? 'bank_details'   then p_changes ->> 'bank_details'   else s.bank_details end,
      updated_at = now(), updated_by = (select auth.uid())
    where s.id = 1;
  else
    update public.countries c
       set payment_methods = p_changes -> 'payment_methods', updated_at = now(), updated_by = (select auth.uid())
     where c.code = p_target;
  end if;
  perform set_config('fiqi.payment_ok', '', true);
end;
$$;
revoke all on function public.apply_payment_change(text, jsonb) from public, anon, authenticated;

/**
 * Ask to change payment details. Returns {status: 'same' | 'sugaya' | 'la ansixiyay', id}.
 * 'sugaya': waits for a second administrator. 'la ansixiyay': there is no other
 * administrator to ask, so it is applied now (and everyone is told).
 */
create or replace function public.request_payment_change(p_target text, p_changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me      public.profiles;
  tgt     text := case when lower(btrim(coalesce(p_target, ''))) = 'org' then 'org' else upper(btrim(coalesce(p_target, ''))) end;
  allowed text[];
  cur     jsonb;
  ch      jsonb := '{}'::jsonb;
  bef     jsonb := '{}'::jsonb;
  k       text;
  v       jsonb;
  other   boolean;
  rid     uuid;
begin
  select * into me from public.profiles where id = (select auth.uid()) and is_active;
  if me.id is null or me.role <> 'maamule' then
    raise exception 'Maamulaha oo keliya ayaa beddeli kara lambarrada lacag-bixinta.' using errcode = '42501';
  end if;
  if not public.mfa_ok() then
    raise exception 'Marka hore ku soo gal xaqiijinta labaad (2FA).' using errcode = '42501';
  end if;

  if tgt = 'org' then
    if me.branch is not null then
      raise exception 'Lambarrada xafiiska dhexe waxaa beddela xafiiska dhexe; kuwa dalkaaga ka beddel Dalkaaga.' using errcode = '42501';
    end if;
    allowed := array['evc_number', 'zaad_number', 'sahal_number', 'edahab_number', 'hawala_details', 'bank_details'];
    select to_jsonb(s) into cur from public.org_settings s where s.id = 1;
  else
    if tgt !~ '^[A-Z]{2}$' then raise exception 'Dal aan la aqoon.' using errcode = '22023'; end if;
    if me.branch is not null and me.branch <> tgt then
      raise exception 'Waxaad beddeli kartaa hababka dalkaaga oo keliya.' using errcode = '42501';
    end if;
    allowed := array['payment_methods'];
    select to_jsonb(c) into cur from public.countries c where c.code = tgt;
    if cur is null then raise exception 'Dalkan lama helin.' using errcode = '22023'; end if;
  end if;

  if jsonb_typeof(p_changes) is distinct from 'object' then raise exception 'Isbeddel khaldan.' using errcode = '22023'; end if;
  for k, v in select * from jsonb_each(p_changes) loop
    if not (k = any (allowed)) then raise exception 'Goobtan lama beddeli karo halkan: %', k using errcode = '22023'; end if;
    if k = 'payment_methods' then
      if not public.valid_payment_methods(v) then raise exception 'Hababka lacag-bixinta qaabkoodu sax ma aha.' using errcode = '22023'; end if;
    else
      if jsonb_typeof(v) not in ('string', 'null') or char_length(coalesce(v #>> '{}', '')) > 600 then
        raise exception 'Qiime khaldan: %', k using errcode = '22023';
      end if;
      v := case when btrim(coalesce(v #>> '{}', '')) = '' then 'null'::jsonb else to_jsonb(btrim(v #>> '{}')) end;
    end if;
    if (cur -> k) is distinct from v then
      ch := ch || jsonb_build_object(k, v);
      bef := bef || jsonb_build_object(k, cur -> k);
    end if;
  end loop;
  if ch = '{}'::jsonb then return jsonb_build_object('status', 'same'); end if;

  -- an earlier open request for the same place gives way to this one
  update public.payment_change_requests
     set status = 'la joojiyay', decided_by = me.id, decided_at = now(), note = 'Codsi cusub ayaa beddelay'
   where target = tgt and status = 'sugaya';

  select exists (
    select 1 from public.profiles p
     where p.role = 'maamule' and p.is_active and p.id <> me.id
       and (p.branch is null or (tgt <> 'org' and p.branch = tgt))
  ) into other;

  if other then
    insert into public.payment_change_requests (target, changes, before, requested_by)
    values (tgt, ch, bef, me.id)
    returning id into rid;
    insert into public.audit_log (actor, actor_name, action, entity, record_id, summary)
    values (me.id, me.full_name, 'codsaday beddel', 'lacag-bixin', rid, public.payment_change_line(tgt, ch) || ' (sugaya maamule labaad)');
    perform public.email_enqueue('lacag_beddel', 'payment_change_requests', rid::text, 'sugaya');
    return jsonb_build_object('status', 'sugaya', 'id', rid);
  end if;

  -- nobody else to ask: applied now, and said loudly
  perform public.apply_payment_change(tgt, ch);
  insert into public.payment_change_requests (target, changes, before, requested_by, status, decided_by, decided_at, note)
  values (tgt, ch, bef, me.id, 'la ansixiyay', me.id, now(), 'Maamule kale ma jiro — isla markiiba waa la dhaqan geliyay')
  returning id into rid;
  insert into public.audit_log (actor, actor_name, action, entity, record_id, summary)
  values (me.id, me.full_name, 'beddelay', 'lacag-bixin', rid, public.payment_change_line(tgt, ch) || ' (maamule kale ma jiro)');
  perform public.email_enqueue('lacag_beddel', 'payment_change_requests', rid::text, 'la ansixiyay');
  return jsonb_build_object('status', 'la ansixiyay', 'id', rid);
end;
$$;
revoke all on function public.request_payment_change(text, jsonb) from public, anon;
grant execute on function public.request_payment_change(text, jsonb) to authenticated;

/**
 * A second administrator decides. Returns 'la ansixiyay', 'la diiday', or
 * 'duugoobay' when the numbers changed since the request (nothing applied).
 */
create or replace function public.decide_payment_change(p_id uuid, p_ok boolean, p_note text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me  public.profiles;
  r   public.payment_change_requests;
  cur jsonb;
  k   text;
  why text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into me from public.profiles where id = (select auth.uid()) and is_active;
  if me.id is null or me.role <> 'maamule' then
    raise exception 'Maamulaha oo keliya ayaa go’aamin kara.' using errcode = '42501';
  end if;
  if not public.mfa_ok() then
    raise exception 'Marka hore ku soo gal xaqiijinta labaad (2FA).' using errcode = '42501';
  end if;
  select * into r from public.payment_change_requests where id = p_id for update;
  if r.id is null or r.status <> 'sugaya' then
    raise exception 'Codsigan lama helin, ama horay ayaa loo go’aamiyay.' using errcode = '22023';
  end if;
  if r.requested_by = me.id then
    raise exception 'Qofka codsaday ma ansixin karo — maamule kale ayaa go’aaminaya.' using errcode = '42501';
  end if;
  if me.branch is not null and me.branch <> r.target then
    raise exception 'Waxaad go’aamin kartaa codsiyada dalkaaga oo keliya.' using errcode = '42501';
  end if;

  if not coalesce(p_ok, false) then
    update public.payment_change_requests set status = 'la diiday', decided_by = me.id, decided_at = now(), note = left(why, 300)
     where id = r.id;
    insert into public.audit_log (actor, actor_name, action, entity, record_id, summary)
    values (me.id, me.full_name, 'diiday beddel', 'lacag-bixin', r.id, public.payment_change_line(r.target, r.changes));
    return 'la diiday';
  end if;

  -- approve only what was asked against: if the numbers moved since, nothing is applied
  if r.target = 'org' then select to_jsonb(s) into cur from public.org_settings s where s.id = 1;
  else select to_jsonb(c) into cur from public.countries c where c.code = r.target; end if;
  for k in select jsonb_object_keys(r.before) loop
    if cur is null or (cur -> k) is distinct from (r.before -> k) then
      update public.payment_change_requests
         set status = 'la joojiyay', decided_by = me.id, decided_at = now(), note = 'Lambarradu way isbeddeleen tan iyo markii la codsaday'
       where id = r.id;
      return 'duugoobay';
    end if;
  end loop;

  perform public.apply_payment_change(r.target, r.changes);
  update public.payment_change_requests set status = 'la ansixiyay', decided_by = me.id, decided_at = now(), note = left(why, 300)
   where id = r.id;
  insert into public.audit_log (actor, actor_name, action, entity, record_id, summary)
  values (me.id, me.full_name, 'ansixiyay beddel', 'lacag-bixin', r.id, public.payment_change_line(r.target, r.changes));
  perform public.email_enqueue('lacag_beddel', 'payment_change_requests', r.id::text, 'la ansixiyay');
  return 'la ansixiyay';
end;
$$;
revoke all on function public.decide_payment_change(uuid, boolean, text) from public, anon;
grant execute on function public.decide_payment_change(uuid, boolean, text) to authenticated;

/** The one who asked (or another administrator of the same place) withdraws an open request. */
create or replace function public.cancel_payment_change(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.profiles;
  r  public.payment_change_requests;
begin
  select * into me from public.profiles where id = (select auth.uid()) and is_active;
  if me.id is null or me.role <> 'maamule' then
    raise exception 'Maamulaha oo keliya.' using errcode = '42501';
  end if;
  select * into r from public.payment_change_requests where id = p_id and status = 'sugaya' for update;
  if r.id is null then raise exception 'Codsigan lama helin, ama horay ayaa loo go’aamiyay.' using errcode = '22023'; end if;
  if me.branch is not null and me.branch <> r.target then
    raise exception 'Waxaad joojin kartaa codsiyada dalkaaga oo keliya.' using errcode = '42501';
  end if;
  update public.payment_change_requests set status = 'la joojiyay', decided_by = me.id, decided_at = now(), note = 'Waa la joojiyay'
   where id = r.id;
  insert into public.audit_log (actor, actor_name, action, entity, record_id, summary)
  values (me.id, me.full_name, 'joojiyay codsi', 'lacag-bixin', r.id, public.payment_change_line(r.target, r.changes));
end;
$$;
revoke all on function public.cancel_payment_change(uuid) from public, anon;
grant execute on function public.cancel_payment_change(uuid) to authenticated;

-- The email to administrators (ogeysiis composes it).
alter table public.email_outbox drop constraint if exists email_outbox_event_check;
alter table public.email_outbox add constraint email_outbox_event_check check (event in (
  'codsi_cusub', 'codsi_la_helay', 'codsi_xaalad', 'fariin_cusub', 'kharash_sugaya', 'ansixin_sugta',
  'tijaabo', 'casuumaad', 'furaha', 'mutadawac_cusub', 'raac_xaqiiji', 'olole_war', 'wadahadal_cusub', 'akoon',
  'lacag_beddel'));

/* ------------------------------------------------------------ 2. exports */

create or replace function public.log_export(p_what text, p_rows integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.profiles;
begin
  select * into me from public.profiles where id = (select auth.uid()) and is_active;
  if me.id is null or me.role not in ('maamule', 'xisaabiye', 'guddi') then
    raise exception 'Shaqaalaha oo keliya.' using errcode = '42501';
  end if;
  insert into public.audit_log (actor, actor_name, action, entity, summary)
  values (me.id, me.full_name, 'soo dejiyay', 'xog',
          left(coalesce(nullif(btrim(p_what), ''), 'xog'), 120) || ' · ' || greatest(coalesce(p_rows, 0), 0) || ' saf');
end;
$$;
revoke all on function public.log_export(text, integer) from public, anon;
grant execute on function public.log_export(text, integer) to authenticated;
