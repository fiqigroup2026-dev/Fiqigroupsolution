-- =============================================================================
-- The giving seasons (research: Islamic Relief "My Ten Nights", scheduled
-- Dhul Hijjah giving, Qurbani; recurring donors stay ~80% vs ~32%).
--
-- 1. Qurbani: a gift can be "qurbaan" — the sacrifice for one or more named
--    people (up to seven names for a shared cow or camel). Projects of the
--    "Qurbaan" kind list their animals and prices in their impact list; staff
--    post the proof (photos, place) after Eid like any other proof.
--
-- 2. Card gifts on a schedule (Stripe):
--      once      one payment
--      monthly   every month until stopped
--      daily     every day for `occurrences` days (the last ten nights of
--                Ramadan, the first ten days of Dhul Hijjah), from `starts_on`
--    Each charge is its own gift and receipt; a daily plan stops by itself.
-- =============================================================================

/* ============================================================== qurbani == */
alter table public.contributions   drop constraint if exists contributions_dedication_kind_check;
alter table public.contributions   add  constraint contributions_dedication_kind_check
  check (dedication_kind is null or dedication_kind in ('xus', 'sharaf', 'qurbaan'));
alter table public.contributions   drop constraint if exists contributions_dedication_name_check;
alter table public.contributions   add  constraint contributions_dedication_name_check
  check (dedication_name is null or char_length(btrim(dedication_name)) between 2 and 400);

alter table public.payment_intents drop constraint if exists payment_intents_dedication_kind_check;
alter table public.payment_intents add  constraint payment_intents_dedication_kind_check
  check (dedication_kind is null or dedication_kind in ('xus', 'sharaf', 'qurbaan'));
alter table public.payment_intents drop constraint if exists payment_intents_dedication_name_check;
alter table public.payment_intents add  constraint payment_intents_dedication_name_check
  check (dedication_name is null or char_length(btrim(dedication_name)) between 2 and 400);

alter table public.card_payments   drop constraint if exists card_payments_dedication_kind_check;
alter table public.card_payments   add  constraint card_payments_dedication_kind_check
  check (dedication_kind is null or dedication_kind in ('xus', 'sharaf', 'qurbaan'));
alter table public.card_payments   drop constraint if exists card_payments_dedication_name_check;
alter table public.card_payments   add  constraint card_payments_dedication_name_check
  check (dedication_name is null or char_length(btrim(dedication_name)) between 2 and 400);

comment on column public.contributions.dedication_kind is
  'xus = qof dhintay · sharaf = qof nool · qurbaan = qurbaanka magacyadan loo gawracayo';

/* ======================================================= card schedules == */
alter table public.card_payments
  add column if not exists cadence     text not null default 'once' check (cadence in ('once', 'monthly', 'daily')),
  add column if not exists occurrences int check (occurrences is null or occurrences between 1 and 30),
  add column if not exists starts_on   date;
alter table public.card_payments drop constraint if exists card_payments_cadence_shape;
alter table public.card_payments add constraint card_payments_cadence_shape check (
  (cadence = 'daily' and occurrences is not null) or (cadence <> 'daily' and occurrences is null));
-- rows written before cadence existed: monthly ones are monthly
update public.card_payments set cadence = 'monthly' where monthly and cadence = 'once';

-- "monthly" (the older flag: any repeating plan) and "cadence" always agree.
create or replace function public.card_cadence_sync()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.cadence = 'once' and new.monthly then new.cadence := 'monthly'; end if;
  new.monthly := new.cadence <> 'once';
  return new;
end; $$;
revoke execute on function public.card_cadence_sync() from public, anon, authenticated;
drop trigger if exists card_payments_cadence_sync on public.card_payments;
create trigger card_payments_cadence_sync before insert or update of cadence, monthly on public.card_payments
  for each row execute function public.card_cadence_sync();
comment on column public.card_payments.cadence is
  'once = hal mar · monthly = bil walba · daily = maalin kasta muddo occurrences maalmood ah (10-ka habeen, 10-ka maalmood)';
