-- =============================================================================
-- Card, Apple Pay and Google Pay — and automatic monthly giving — through
-- Stripe Checkout, for the diaspora (who rarely have a Somali mobile wallet).
--
-- Off until an administrator switches it on AND the Stripe keys are set
-- (STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET as function secrets). The same
-- rules as WaafiPay:
--   card_payments    our record of every attempt, written BEFORE Stripe is
--                    called; the public never reads it
--   contributions    credited only by the signed webhook (source 'kaar',
--                    method 'Kaar'), once per Stripe payment or monthly
--                    invoice (gateway_ref is unique), never edited or deleted
--                    by a person afterwards — a refund marks it 'la joojiyay'
-- =============================================================================

alter table public.org_settings
  add column if not exists card_payments_enabled boolean not null default false,
  add column if not exists card_payment_note text
    check (card_payment_note is null or char_length(card_payment_note) <= 300);
comment on column public.org_settings.card_payments_enabled is
  'Lacag-bixinta kaarka (Stripe: kaar, Apple Pay, Google Pay, bil walba) — waa dansan tahay ilaa maamuluhu shido';

alter type public.contribution_method add value if not exists 'Kaar';

create table if not exists public.card_payments (
  id                      uuid primary key default gen_random_uuid(),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  reference_id            text not null unique check (reference_id ~ '^[A-Za-z0-9._-]{8,50}$'),
  campaign_id             uuid not null references public.campaigns (id) on delete restrict,
  amount                  numeric(14,2) not null check (amount >= 1 and amount <= 10000),
  currency                text not null default 'USD' check (currency = 'USD'),
  fund                    public.fund_type not null default 'Guud' check (fund in ('Guud', 'Zakada', 'Sadaqo')),
  donor_name              text not null check (char_length(btrim(donor_name)) between 2 and 160),
  is_anonymous            boolean not null default false,
  email                   text check (email is null or (char_length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  monthly                 boolean not null default false,
  status                  text not null default 'pending'
                            check (status in ('pending', 'paid', 'active', 'cancelled', 'failed', 'expired')),
  stripe_session_id       text unique,
  stripe_subscription_id  text unique,
  stripe_customer_id      text,
  fundraiser_id           uuid references public.fundraisers (id) on delete set null,
  dedication_kind         text check (dedication_kind is null or dedication_kind in ('xus', 'sharaf')),
  dedication_name         text check (dedication_name is null or char_length(btrim(dedication_name)) between 2 and 120),
  client_hash             text,
  message                 text check (message is null or char_length(message) <= 500)
);
comment on table public.card_payments is
  'Isku-day kasta oo kaar/Apple Pay/Google Pay ah (Stripe) — waxaa la qoraa ka hor intaan Stripe la la xiriirin';
create index if not exists card_payments_status_idx on public.card_payments (status, created_at desc);
create index if not exists card_payments_campaign_idx on public.card_payments (campaign_id);
create index if not exists card_payments_fundraiser_idx on public.card_payments (fundraiser_id);
create index if not exists card_payments_client_idx on public.card_payments (client_hash, created_at desc);
drop trigger if exists card_payments_set_updated_at on public.card_payments;
create trigger card_payments_set_updated_at before update on public.card_payments
  for each row execute function public.set_updated_at();

alter table public.card_payments enable row level security;
drop policy if exists "staff read card payments" on public.card_payments;
create policy "staff read card payments" on public.card_payments for select to authenticated
  using (public.has_role('maamule', 'xisaabiye', 'guddi'));
-- no insert/update/delete policies: only the payment functions (service role) write it

-- Contributions credited by Stripe.
alter table public.contributions drop constraint if exists contributions_source_check;
alter table public.contributions add constraint contributions_source_check check (source in ('gacan', 'waafipay', 'kaar'));
alter table public.contributions
  add column if not exists card_payment_id uuid references public.card_payments (id) on delete restrict,
  add column if not exists gateway_ref text;
create unique index if not exists contributions_gateway_ref_idx on public.contributions (gateway_ref) where gateway_ref is not null;
create index if not exists contributions_card_payment_idx on public.contributions (card_payment_id);
comment on column public.contributions.gateway_ref is
  'Stripe payment / invoice id — hal tabaruc oo keliya bixin kasta (lama labanlaabi karo)';

-- What a payment gateway took cannot be changed or deleted by a person.
create or replace function public.guard_gateway_contribution()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.source in ('waafipay', 'kaar') and (select auth.uid()) is not null then
    if new.amount is distinct from old.amount
       or new.currency is distinct from old.currency
       or new.reference is distinct from old.reference
       or new.source is distinct from old.source
       or new.payment_intent_id is distinct from old.payment_intent_id
       or new.card_payment_id is distinct from old.card_payment_id
       or new.gateway_ref is distinct from old.gateway_ref
       or new.status is distinct from old.status then
      raise exception 'Lacag-bixinta online qiimaheeda, tixraaceeda iyo xaaladdeeda lama bedeli karo'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.guard_gateway_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.source in ('waafipay', 'kaar') and (select auth.uid()) is not null then
    raise exception 'Lacag-bixinta online lama tirtiri karo; haddii la celiyay, waxay noqonaysaa "la joojiyay"'
      using errcode = '42501';
  end if;
  return old;
end;
$$;
