-- Scheduled jobs and an error log of our own.
--
--  1. Retries. An email or push that failed (provider down, timeout) used to wait until the
--     next one was queued. Every 10 minutes job_retry_outbox() asks ogeysiis to send what is
--     still waiting — only when something is.
--  2. The week in one email. Saturday morning, head office's administrators, treasurers and
--     committee get what came in, what went out, and what is waiting for them (toddobaad).
--     A week with nothing in it sends nothing. Switchable in Dejinta → Email.
--  3. Errors people hit. The site, the portal and the app report script errors to
--     client_errors through log_client_error(): one row per distinct error per day, with a
--     count, so the table stays small; no names, emails, phone numbers or tokens are kept.
--     Only head office's administrators can read it. Kept 60 days.
--
-- The jobs run with pg_cron where it exists (Supabase). The logic lives in plain functions,
-- so the tests (PGlite, no pg_cron) call them directly.

/* ------------------------------------------------------------------ 1. the email event */

alter table public.email_outbox drop constraint if exists email_outbox_event_check;
alter table public.email_outbox add constraint email_outbox_event_check check (event in (
  'codsi_cusub', 'codsi_la_helay', 'codsi_xaalad', 'fariin_cusub', 'kharash_sugaya', 'ansixin_sugta',
  'tijaabo', 'casuumaad', 'furaha', 'mutadawac_cusub', 'raac_xaqiiji', 'olole_war', 'wadahadal_cusub', 'akoon',
  'lacag_beddel', 'toddobaad'));

-- Same as before, plus the switch for the weekly email ('toddobaad').
create or replace function public.email_enqueue(p_event text, p_table text, p_id text, p_detail text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  flag  text := case
                  when p_event = 'codsi_cusub' then 'codsi'
                  when p_event in ('codsi_la_helay', 'codsi_xaalad') then 'codsade'
                  when p_event = 'fariin_cusub' then 'fariin'
                  when p_event = 'kharash_sugaya' then 'kharash'
                  when p_event = 'ansixin_sugta' then 'ansixin'
                  when p_event = 'mutadawac_cusub' then 'mutadawac'
                  when p_event = 'olole_war' then 'raacayaal'
                  when p_event = 'toddobaad' then 'toddobaad'
                end;
  flags jsonb;
  oid   bigint;
  url   text;
  key   text;
begin
  select s.notify into flags from public.org_settings s where s.id = 1;
  if flag is not null and coalesce((flags ->> flag)::boolean, true) = false then return; end if;

  insert into public.email_outbox (event, ref_table, ref_id, detail) values (p_event, p_table, p_id, p_detail)
  returning id into oid;

  select value into url from public.integration_secrets where name = 'ogeysiis_url';
  select value into key from public.integration_secrets where name = 'ogeysiis_key';
  if url is null or key is null then return; end if;
  begin
    perform net.http_post(
      url := url,
      body := jsonb_build_object('outbox', oid),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-ogeysiis-key', key),
      timeout_milliseconds := 10000);
  exception when others then null;
  end;
end; $$;
revoke all on function public.email_enqueue(text, text, text, text) from public, anon, authenticated;

/* ------------------------------------------------------------------ 2. the error log */

create table if not exists public.client_errors (
  id           bigint generated always as identity primary key,
  day          date not null default current_date,
  source       text not null check (source in ('site', 'portal', 'app')),
  fingerprint  text not null,
  message      text not null,
  where_at     text,               -- page path or app screen, never a query string
  detail       text,               -- the first lines of the stack
  app_version  text,
  hits         int not null default 1,
  first_at     timestamptz not null default now(),
  last_at      timestamptz not null default now(),
  unique (day, fingerprint)
);
comment on table public.client_errors is 'Khaladaadka bogagga, portalka iyo app-ka — mid kasta hal mar maalintii, iyo inta jeer ee dhacay';
create index if not exists client_errors_last_idx on public.client_errors (last_at desc);
alter table public.client_errors enable row level security;
drop policy if exists client_errors_read on public.client_errors;
create policy client_errors_read on public.client_errors for select to authenticated
  using (public.has_role('maamule') and public.my_branch() is null);
revoke all on public.client_errors from anon;
revoke insert, update, delete on public.client_errors from authenticated;
grant select on public.client_errors to authenticated;

-- What a report may contain: no addresses, numbers or tokens survive.
create or replace function public.scrub_error_text(p text, p_len int)
returns text language sql immutable set search_path = '' as $$
  select nullif(btrim(left(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(coalesce(p, ''), '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[email]', 'g'),
        '(eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*)', '[token]', 'g'),
      '[?#][^\s)''"]*', '', 'g'),                     -- query strings and fragments (receipt tokens, auth links)
    '\+?\d[\d\s-]{6,}\d', '[number]', 'g'),
  p_len)), '');
$$;

create or replace function public.log_client_error(p_source text, p_message text, p_where text default null,
                                                   p_detail text default null, p_version text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  msg text := public.scrub_error_text(p_message, 300);
  loc text := public.scrub_error_text(p_where, 160);
  fp  text;
begin
  if p_source not in ('site', 'portal', 'app') or msg is null then return; end if;
  -- a flood (a bug in a loop, or someone scripting this) can add at most 300 distinct rows a day
  if (select count(*) from public.client_errors where day = current_date) >= 300 then
    update public.client_errors set hits = hits + 1, last_at = now()
     where day = current_date and fingerprint = md5(p_source || '|' || msg || '|' || coalesce(loc, ''));
    return;
  end if;
  fp := md5(p_source || '|' || msg || '|' || coalesce(loc, ''));
  insert into public.client_errors (source, fingerprint, message, where_at, detail, app_version)
  values (p_source, fp, msg, loc, public.scrub_error_text(p_detail, 1200), public.scrub_error_text(p_version, 40))
  on conflict (day, fingerprint) do update set hits = public.client_errors.hits + 1, last_at = now();
end; $$;
revoke all on function public.log_client_error(text, text, text, text, text) from public;
grant execute on function public.log_client_error(text, text, text, text, text) to anon, authenticated;

/* ------------------------------------------------------------------ 3. the week's numbers */

-- Everything the weekly email says, in one place (ogeysiis reads it with the service key).
-- Money is per currency: dollars and shillings are never added together.
create or replace function public.week_summary(p_days int default 7)
returns jsonb language sql stable security definer set search_path = '' as $$
  with w as (select now() - make_interval(days => greatest(1, least(p_days, 31))) as since)
  select jsonb_build_object(
    'since', (select since from w),
    'until', now(),
    'gifts', coalesce((select jsonb_agg(jsonb_build_object('currency', currency, 'n', n, 'amount', amount) order by currency)
               from (select c.currency, count(*) n, sum(c.amount) amount from public.contributions c, w
                     where c.status = 'la helay' and c.created_at >= w.since group by c.currency) g), '[]'::jsonb),
    'spent', coalesce((select jsonb_agg(jsonb_build_object('currency', currency, 'n', n, 'amount', amount) order by currency)
               from (select e.currency, count(*) n, sum(e.amount) amount from public.expenses e, w
                     where e.status = 'la ansixiyay' and e.approved_at >= w.since group by e.currency) s), '[]'::jsonb),
    'expenses_waiting', (select count(*) from public.expenses where status = 'la gudbiyay'),
    'help_new',         (select count(*) from public.help_requests h, w where h.created_at >= w.since),
    'help_open',        (select count(*) from public.help_requests where status in ('cusub', 'la eegayaa')),
    'messages_new',     (select count(*) from public.contact_messages m, w where m.created_at >= w.since),
    'volunteers_new',   (select count(*) from public.volunteers v, w where v.created_at >= w.since),
    'pay_changes_waiting', (select count(*) from public.payment_change_requests where status = 'sugaya'),
    'online_stuck',     (select count(*) from public.payment_intents where status = 'pending' and created_at < now() - interval '15 minutes'),
    'emails_failed',    (select count(*) from public.email_outbox o, w where o.status = 'khalad' and o.created_at >= w.since),
    'errors',           (select count(*) from public.client_errors e, w where e.last_at >= w.since),
    'error_hits',       (select coalesce(sum(hits), 0) from public.client_errors e, w where e.last_at >= w.since)
  );
$$;

/* ------------------------------------------------------------------ 4. the jobs */

-- Ask ogeysiis to send what is still waiting. Returns how many calls it made (0, 1 or 2).
create or replace function public.job_retry_outbox()
returns int language plpgsql security definer set search_path = '' as $$
declare
  url text; key text; n int := 0;
begin
  select value into url from public.integration_secrets where name = 'ogeysiis_url';
  select value into key from public.integration_secrets where name = 'ogeysiis_key';
  if url is null or key is null then return 0; end if;
  -- emails: waiting or failed, fewer than 5 tries, not brand new (the first send may still be on its way)
  if exists (select 1 from public.email_outbox
              where status in ('sugaya', 'khalad') and attempts < 5
                and created_at < now() - interval '2 minutes' and created_at > now() - interval '3 days') then
    perform net.http_post(url := url, body := '{}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-ogeysiis-key', key), timeout_milliseconds := 20000);
    n := n + 1;
  end if;
  -- pushes: waiting, from the last day (ogeysiis drops older ones)
  if exists (select 1 from public.push_outbox
              where status = 'sugaya' and created_at < now() - interval '2 minutes' and created_at > now() - interval '1 day') then
    perform net.http_post(url := url, body := jsonb_build_object('push', 0),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-ogeysiis-key', key), timeout_milliseconds := 20000);
    n := n + 1;
  end if;
  return n;
end; $$;

-- Queue the weekly email, once per ISO week.
create or replace function public.job_weekly_summary()
returns boolean language plpgsql security definer set search_path = '' as $$
declare wk text := to_char(now(), 'IYYY-"W"IW');
begin
  if exists (select 1 from public.email_outbox where event = 'toddobaad' and ref_id = wk) then return false; end if;
  perform public.email_enqueue('toddobaad', null, wk, null);
  return exists (select 1 from public.email_outbox where event = 'toddobaad' and ref_id = wk);
end; $$;

-- Housekeeping: the error log keeps 60 days.
create or replace function public.job_prune()
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from public.client_errors where day < current_date - 60;
  get diagnostics n = row_count;
  return n;
end; $$;

revoke all on function public.week_summary(int) from public, anon, authenticated;
revoke all on function public.job_retry_outbox() from public, anon, authenticated;
revoke all on function public.job_weekly_summary() from public, anon, authenticated;
revoke all on function public.job_prune() from public, anon, authenticated;
grant execute on function public.week_summary(int) to service_role;

-- The schedule (times are UTC; Somalia is UTC+3).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('fiqi-retry-outbox', '*/10 * * * *', 'select public.job_retry_outbox()');
    perform cron.schedule('fiqi-weekly-summary', '0 5 * * 6', 'select public.job_weekly_summary()');   -- Saturday 08:00 in Mogadishu
    perform cron.schedule('fiqi-prune', '30 0 * * *', 'select public.job_prune()');
  end if;
end $$;
