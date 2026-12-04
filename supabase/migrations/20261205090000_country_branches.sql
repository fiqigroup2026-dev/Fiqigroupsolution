-- Country branches (laamaha dalalka) and country-specific public content.
--
-- 1. public.countries: the countries Fiqi Group serves (Somalia and the main
--    diaspora countries), each with its own contact person, phone/WhatsApp
--    and ways to give. Empty fields fall back to org_settings (head office).
-- 2. profiles.branch: a staff member's country branch. NULL = head office,
--    who see and manage every country. A branch member of staff (maamule,
--    xisaabiye or guddi with a branch) sees and changes only rows of their
--    own country. For members (xubin) it is only their home country.
-- 3. Every branch-owned table gets a country column. Child rows take it
--    from their parent (campaign, account, help request, member) in a
--    trigger, so the browser never decides it. One RESTRICTIVE policy per
--    table adds the branch rule on top of every existing role/2FA policy.
-- 4. Public views expose the campaign's country, so the public site and app
--    can put the visitor's country first.
--
-- The public views run with their owner's rights, so the branch policies
-- (which apply to signed-in users only) never hide anything from the public.

-- ============================================================ countries ==

create table if not exists public.countries (
  code             text primary key check (code ~ '^[A-Z]{2}$'),
  name             text not null check (char_length(name) between 2 and 60),      -- Somali name
  name_en          text not null check (char_length(name_en) between 2 and 60),
  dial_code        text not null check (dial_code ~ '^[0-9]{1,4}$'),               -- without +
  sort             smallint not null default 100,
  is_active        boolean not null default true,
  contact_name     text check (contact_name is null or char_length(contact_name) <= 120),
  phone            text check (phone is null or char_length(phone) <= 40),
  whatsapp         text check (whatsapp is null or char_length(whatsapp) <= 40),
  email            text check (email is null or char_length(email) <= 160),
  address          text check (address is null or char_length(address) <= 300),
  payment_methods  jsonb not null default '[]'::jsonb,
  payment_note     text check (payment_note is null or char_length(payment_note) <= 500),
  updated_at       timestamptz not null default now(),
  updated_by       uuid references public.profiles (id) on delete set null
);

comment on table public.countries is
  'Dalalka uu ururku ka shaqeeyo: xiriirka iyo hababka lacag-bixinta ee dal walba (madhan = xafiiska dhexe)';
comment on column public.countries.payment_methods is
  'Liis: [{"kind":"mobile|bank|hawala|online|other","name":"EVC Plus","details":"+252 61 …","note":"…"}]';

create or replace function public.valid_payment_methods(m jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(m) = 'array'
     and jsonb_array_length(m) <= 12
     and not exists (
       select 1 from jsonb_array_elements(m) e
        where jsonb_typeof(e) <> 'object'
           or char_length(coalesce(e ->> 'name', '')) not between 1 and 60
           or char_length(coalesce(e ->> 'details', '')) not between 1 and 400
           or char_length(coalesce(e ->> 'note', '')) > 200
           or coalesce(e ->> 'kind', 'other') not in ('mobile', 'bank', 'hawala', 'online', 'other'));
$$;

alter table public.countries drop constraint if exists countries_payment_methods_valid;
alter table public.countries add constraint countries_payment_methods_valid
  check (public.valid_payment_methods(payment_methods));

-- Seeded with names and dialling codes only. Contacts and payment numbers are
-- left empty on purpose (as in org_settings): a wrong number on a donation
-- page sends people's money to a stranger, so a person who knows enters them.
insert into public.countries (code, name, name_en, dial_code, sort) values
  ('SO', 'Soomaaliya',          'Somalia',              '252', 1),
  ('DJ', 'Jabuuti',             'Djibouti',             '253', 10),
  ('ET', 'Itoobiya',            'Ethiopia',             '251', 11),
  ('KE', 'Kenya',               'Kenya',                '254', 12),
  ('UG', 'Uganda',              'Uganda',               '256', 13),
  ('AE', 'Imaaraadka Carabta',  'United Arab Emirates', '971', 20),
  ('SA', 'Sacuudi Carabiya',    'Saudi Arabia',         '966', 21),
  ('QA', 'Qadar',               'Qatar',                '974', 22),
  ('TR', 'Turkiga',             'Türkiye',              '90',  23),
  ('GB', 'Ingiriiska',          'United Kingdom',       '44',  30),
  ('SE', 'Iswiidhan',           'Sweden',               '46',  31),
  ('NO', 'Noorweey',            'Norway',               '47',  32),
  ('DK', 'Denmark',             'Denmark',              '45',  33),
  ('FI', 'Finland',             'Finland',              '358', 34),
  ('NL', 'Holland',             'Netherlands',          '31',  35),
  ('DE', 'Jarmalka',            'Germany',              '49',  36),
  ('US', 'Maraykanka',          'United States',        '1',   40),
  ('CA', 'Kanada',              'Canada',               '1',   41),
  ('AU', 'Awstaraaliya',        'Australia',            '61',  50)
on conflict (code) do nothing;

alter table public.countries enable row level security;

-- ======================================================= staff branches ==

alter table public.profiles
  add column if not exists branch text references public.countries (code);
comment on column public.profiles.branch is
  'Laanta shaqaalaha (dalka). NULL = xafiiska dhexe oo arka dalal oo dhan. Xubnaha: dalkooda.';
create index if not exists profiles_branch_idx on public.profiles (branch);

/** The caller's branch while they hold a staff role; NULL for head office, members and the public. */
create or replace function public.my_branch()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.branch
  from public.profiles p
  where p.id = (select auth.uid())
    and p.is_active
    and p.role in ('maamule', 'xisaabiye', 'guddi')
$$;

/** May the caller touch a row of this country? Head office and non-staff: yes (their other policies decide). */
create or replace function public.branch_ok(c text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(c = public.my_branch(), public.my_branch() is null)
$$;

revoke all on function public.my_branch() from public;
revoke all on function public.branch_ok(text) from public;
grant execute on function public.my_branch() to anon, authenticated, service_role;
grant execute on function public.branch_ok(text) to anon, authenticated, service_role;

-- countries: everyone reads; head-office maamule adds or removes; a branch
-- maamule edits their own country's contacts and payment methods.
drop policy if exists "anyone may read countries" on public.countries;
create policy "anyone may read countries"
  on public.countries for select to anon, authenticated using (true);

drop policy if exists "maamule edits a country" on public.countries;
create policy "maamule edits a country"
  on public.countries for update to authenticated
  using (public.has_role('maamule') and public.branch_ok(code))
  with check (public.has_role('maamule') and public.branch_ok(code));

drop policy if exists "head office adds countries" on public.countries;
create policy "head office adds countries"
  on public.countries for insert to authenticated
  with check (public.has_role('maamule') and (select public.my_branch()) is null);

drop policy if exists "head office removes countries" on public.countries;
create policy "head office removes countries"
  on public.countries for delete to authenticated
  using (public.has_role('maamule') and (select public.my_branch()) is null);

drop policy if exists "2fa insert countries" on public.countries;
create policy "2fa insert countries" on public.countries as restrictive for insert to authenticated with check (public.mfa_ok());
drop policy if exists "2fa update countries" on public.countries;
create policy "2fa update countries" on public.countries as restrictive for update to authenticated using (public.mfa_ok()) with check (public.mfa_ok());
drop policy if exists "2fa delete countries" on public.countries;
create policy "2fa delete countries" on public.countries as restrictive for delete to authenticated using (public.mfa_ok());

create or replace function public.guard_country_edit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and public.my_branch() is not null and (
       new.code is distinct from old.code or new.name is distinct from old.name
    or new.name_en is distinct from old.name_en or new.dial_code is distinct from old.dial_code
    or new.sort is distinct from old.sort or new.is_active is distinct from old.is_active) then
    raise exception 'Magaca, lambarka dalka iyo xaaladda waxaa bedeli kara maamulaha guud oo keliya'
      using errcode = '42501';
  end if;
  new.updated_at := now();
  new.updated_by := coalesce((select auth.uid()), new.updated_by);
  return new;
end; $$;

drop trigger if exists countries_guard on public.countries;
create trigger countries_guard before update on public.countries
  for each row execute function public.guard_country_edit();

-- ======================================================= country columns ==

alter table public.campaigns          add column if not exists country text references public.countries (code);
alter table public.contributions      add column if not exists country text references public.countries (code);
alter table public.expenses           add column if not exists country text references public.countries (code);
alter table public.beneficiaries      add column if not exists country text references public.countries (code);
alter table public.campaign_updates   add column if not exists country text references public.countries (code);
alter table public.campaign_matches   add column if not exists country text references public.countries (code);
alter table public.fundraisers        add column if not exists country text references public.countries (code);
alter table public.followers          add column if not exists country text references public.countries (code);
alter table public.support_messages   add column if not exists country text references public.countries (code);
alter table public.payment_intents    add column if not exists country text references public.countries (code);
alter table public.help_requests      add column if not exists country text references public.countries (code);
alter table public.help_request_notes add column if not exists country text references public.countries (code);
alter table public.members            add column if not exists country text references public.countries (code);
alter table public.volunteers         add column if not exists country text references public.countries (code);
alter table public.money_accounts     add column if not exists country text references public.countries (code);
alter table public.account_checks     add column if not exists country text references public.countries (code);
alter table public.account_transfers  add column if not exists country text references public.countries (code);
alter table public.account_transfers  add column if not exists to_country text references public.countries (code);
alter table public.contact_messages   add column if not exists country text references public.countries (code);
alter table public.invitations        add column if not exists country text references public.countries (code);
alter table public.wells              add column if not exists country text default 'SO' references public.countries (code);
alter table public.audit_log          add column if not exists country text;
alter table public.user_invites       add column if not exists branch text references public.countries (code);

comment on column public.campaigns.country is 'Dalka ololaha (laanta). NULL = xafiiska dhexe / dhammaan';
comment on column public.money_accounts.country is 'Laanta akoonku ka tirsan yahay. NULL = xafiiska dhexe';

create index if not exists campaigns_country_idx        on public.campaigns (country);
create index if not exists contributions_country_idx    on public.contributions (country);
create index if not exists expenses_country_idx         on public.expenses (country);
create index if not exists help_requests_country_idx    on public.help_requests (country);
create index if not exists campaign_updates_country_idx on public.campaign_updates (country);
create index if not exists volunteers_country_idx       on public.volunteers (country);
create index if not exists members_country_idx          on public.members (country);
create index if not exists audit_log_country_idx        on public.audit_log (country);

-- Existing wells are all in Somalia.
update public.wells set country = 'SO' where country is null;

-- ============================================== who decides a row's country ==

/**
 * Child rows take their country from their parent, so a form can't put a
 * gift for a Kenyan campaign into another country's books. Rows that own
 * their country (campaigns, accounts, help requests, …) default to the
 * branch of the staff member who creates them.
 */
create or replace function public.set_row_country()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c          text;
  has_parent boolean := true;
  acc        text;
begin
  if tg_table_name = 'contributions' then
    -- Member dues belong to the member's branch, whatever campaign collects them.
    if new.member_id is not null then
      select m.country into c from public.members m where m.id = new.member_id;
    elsif new.campaign_id is not null then
      select x.country into c from public.campaigns x where x.id = new.campaign_id;
    elsif new.account_id is not null then
      select a.country into c from public.money_accounts a where a.id = new.account_id;
    else
      has_parent := false;
    end if;

  elsif tg_table_name = 'expenses' then
    if new.campaign_id is not null then
      select x.country into c from public.campaigns x where x.id = new.campaign_id;
    elsif new.account_id is not null then
      select a.country into c from public.money_accounts a where a.id = new.account_id;
    else
      has_parent := false;
    end if;

  elsif tg_table_name = 'beneficiaries' then
    if new.campaign_id is not null then
      select x.country into c from public.campaigns x where x.id = new.campaign_id;
    elsif new.expense_id is not null then
      select e.country into c from public.expenses e where e.id = new.expense_id;
    else
      has_parent := false;
    end if;

  elsif tg_table_name in ('campaign_updates', 'campaign_matches', 'fundraisers', 'followers', 'payment_intents') then
    if new.campaign_id is not null then
      select x.country into c from public.campaigns x where x.id = new.campaign_id;
    else
      has_parent := false;
    end if;

  elsif tg_table_name = 'support_messages' then
    if new.campaign_id is not null then
      select x.country into c from public.campaigns x where x.id = new.campaign_id;
    elsif new.fundraiser_id is not null then
      select f.country into c from public.fundraisers f where f.id = new.fundraiser_id;
    else
      has_parent := false;
    end if;

  elsif tg_table_name = 'help_request_notes' then
    select h.country into c from public.help_requests h where h.id = new.request_id;

  elsif tg_table_name = 'account_checks' then
    select a.country into c from public.money_accounts a where a.id = new.account_id;

  elsif tg_table_name = 'account_transfers' then
    select a.country into c from public.money_accounts a where a.id = new.from_account;
    new.to_country := (select a.country from public.money_accounts a where a.id = new.to_account);

  else
    has_parent := false;   -- the table owns its country
  end if;

  if has_parent then
    new.country := c;
  elsif tg_op = 'INSERT' then
    new.country := coalesce(new.country, public.my_branch());
  end if;

  -- A branch's own wallet or bank account only holds that branch's money.
  -- (A head-office account, with no country, may receive any branch's.)
  if tg_table_name in ('contributions', 'expenses') then
    if new.account_id is not null then
      select a.country into acc from public.money_accounts a where a.id = new.account_id;
      if acc is not null and acc is distinct from new.country then
        raise exception 'Akoonkan lacageed wuxuu ka tirsan yahay laan kale (%). Dooro akoon ka mid ah laanta %.',
          acc, coalesce(new.country, 'xafiiska dhexe') using errcode = '23514';
      end if;
    end if;
  end if;

  return new;
end; $$;

do $$
declare t text;
begin
  -- children: recomputed on every insert and update
  foreach t in array array['contributions', 'expenses', 'beneficiaries', 'campaign_updates', 'campaign_matches',
                           'fundraisers', 'followers', 'support_messages', 'payment_intents', 'help_request_notes',
                           'account_checks', 'account_transfers'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_country', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.set_row_country()',
                   t || '_country', t);
  end loop;
  -- owners: only the default on insert
  foreach t in array array['campaigns', 'money_accounts', 'members', 'help_requests', 'volunteers',
                           'contact_messages', 'invitations', 'wells'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_country', t);
    execute format('create trigger %I before insert on public.%I for each row execute function public.set_row_country()',
                   t || '_country', t);
  end loop;
end $$;

/** Moving a campaign or an account to another country: only while no money is booked to it. */
create or replace function public.guard_country_move()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.country is not distinct from old.country then return new; end if;

  if tg_table_name = 'campaigns' then
    if exists (select 1 from public.contributions where campaign_id = old.id)
       or exists (select 1 from public.expenses where campaign_id = old.id) then
      raise exception 'Ololahan lacag ayaa lagu diiwaan geliyay, sidaas darteed dal kale looma wareejin karo.'
        using errcode = '23514';
    end if;
  elsif tg_table_name = 'money_accounts' then
    if exists (select 1 from public.contributions where account_id = old.id)
       or exists (select 1 from public.expenses where account_id = old.id)
       or exists (select 1 from public.account_transfers where from_account = old.id or to_account = old.id)
       or exists (select 1 from public.account_checks where account_id = old.id) then
      raise exception 'Akoonkan dhaqdhaqaaq ayaa ku jira, sidaas darteed laan kale looma wareejin karo.'
        using errcode = '23514';
    end if;
  end if;
  return new;
end; $$;

/** After a campaign or help request moves, its children follow. */
create or replace function public.cascade_country()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.country is not distinct from old.country then return null; end if;
  if tg_table_name = 'campaigns' then
    update public.campaign_updates set country = new.country where campaign_id = new.id;
    update public.campaign_matches set country = new.country where campaign_id = new.id;
    update public.fundraisers      set country = new.country where campaign_id = new.id;
    update public.followers        set country = new.country where campaign_id = new.id;
    update public.payment_intents  set country = new.country where campaign_id = new.id;
    update public.beneficiaries    set country = new.country where campaign_id = new.id;
    update public.support_messages set country = new.country
     where campaign_id = new.id or fundraiser_id in (select f.id from public.fundraisers f where f.campaign_id = new.id);
  elsif tg_table_name = 'help_requests' then
    update public.help_request_notes set country = new.country where request_id = new.id;
  end if;
  return null;
end; $$;

drop trigger if exists campaigns_country_move on public.campaigns;
create trigger campaigns_country_move before update of country on public.campaigns
  for each row execute function public.guard_country_move();
drop trigger if exists money_accounts_country_move on public.money_accounts;
create trigger money_accounts_country_move before update of country on public.money_accounts
  for each row execute function public.guard_country_move();
drop trigger if exists campaigns_country_cascade on public.campaigns;
create trigger campaigns_country_cascade after update of country on public.campaigns
  for each row execute function public.cascade_country();
drop trigger if exists help_requests_country_cascade on public.help_requests;
create trigger help_requests_country_cascade after update of country on public.help_requests
  for each row execute function public.cascade_country();

-- ======================================================= branch policies ==
-- RESTRICTIVE: they narrow what the existing policies allow, never widen it.
-- Signed-in users only; the public (anon) and the gateway (service role) are
-- unaffected. "(select …)" makes Postgres compute the caller's branch once.

do $$
declare t text;
begin
  foreach t in array array['campaigns', 'contributions', 'expenses', 'beneficiaries', 'campaign_updates',
                           'campaign_matches', 'fundraisers', 'followers', 'support_messages', 'payment_intents',
                           'help_requests', 'help_request_notes', 'members', 'volunteers', 'money_accounts',
                           'account_checks'] loop
    execute format('drop policy if exists "branch scope" on public.%I', t);
    execute format($p$create policy "branch scope" on public.%I as restrictive for all to authenticated
                      using ((select public.my_branch()) is null or country = (select public.my_branch()))
                      with check ((select public.my_branch()) is null or country = (select public.my_branch()))$p$, t);
  end loop;

  -- Tables the public writes to: the branch rule applies to reading and
  -- handling them, not to submitting (a branch officer may use the public form).
  foreach t in array array['contact_messages', 'invitations', 'wells', 'audit_log'] loop
    execute format('drop policy if exists "branch scope read" on public.%I', t);
    execute format($p$create policy "branch scope read" on public.%I as restrictive for select to authenticated
                      using ((select public.my_branch()) is null or country = (select public.my_branch()))$p$, t);
  end loop;
  foreach t in array array['contact_messages', 'invitations', 'wells'] loop
    execute format('drop policy if exists "branch scope update" on public.%I', t);
    execute format($p$create policy "branch scope update" on public.%I as restrictive for update to authenticated
                      using ((select public.my_branch()) is null or country = (select public.my_branch()))
                      with check ((select public.my_branch()) is null or country = (select public.my_branch()))$p$, t);
    execute format('drop policy if exists "branch scope delete" on public.%I', t);
    execute format($p$create policy "branch scope delete" on public.%I as restrictive for delete to authenticated
                      using ((select public.my_branch()) is null or country = (select public.my_branch()))$p$, t);
  end loop;

  -- Head office only: organisation-wide settings, closing months, outbox, gateway events.
  foreach t in array array['org_settings', 'closed_periods'] loop
    execute format('drop policy if exists "head office writes" on public.%I', t);
    execute format($p$create policy "head office writes" on public.%I as restrictive for insert to authenticated
                      with check ((select public.my_branch()) is null)$p$, t);
    execute format('drop policy if exists "head office edits" on public.%I', t);
    execute format($p$create policy "head office edits" on public.%I as restrictive for update to authenticated
                      using ((select public.my_branch()) is null) with check ((select public.my_branch()) is null)$p$, t);
    execute format('drop policy if exists "head office deletes" on public.%I', t);
    execute format($p$create policy "head office deletes" on public.%I as restrictive for delete to authenticated
                      using ((select public.my_branch()) is null)$p$, t);
  end loop;
  foreach t in array array['email_outbox', 'webhook_events'] loop
    execute format('drop policy if exists "head office reads" on public.%I', t);
    execute format($p$create policy "head office reads" on public.%I as restrictive for select to authenticated
                      using ((select public.my_branch()) is null)$p$, t);
  end loop;
end $$;

-- Transfers: a branch sees money coming in or going out, and moves money only
-- between its own accounts. Head office moves money between branches.
drop policy if exists "branch scope read" on public.account_transfers;
create policy "branch scope read" on public.account_transfers as restrictive for select to authenticated
  using ((select public.my_branch()) is null or country = (select public.my_branch()) or to_country = (select public.my_branch()));
drop policy if exists "branch scope insert" on public.account_transfers;
create policy "branch scope insert" on public.account_transfers as restrictive for insert to authenticated
  with check ((select public.my_branch()) is null or (country = (select public.my_branch()) and to_country = (select public.my_branch())));
drop policy if exists "branch scope update" on public.account_transfers;
create policy "branch scope update" on public.account_transfers as restrictive for update to authenticated
  using ((select public.my_branch()) is null or (country = (select public.my_branch()) and to_country = (select public.my_branch())))
  with check ((select public.my_branch()) is null or (country = (select public.my_branch()) and to_country = (select public.my_branch())));
drop policy if exists "branch scope delete" on public.account_transfers;
create policy "branch scope delete" on public.account_transfers as restrictive for delete to authenticated
  using ((select public.my_branch()) is null or (country = (select public.my_branch()) and to_country = (select public.my_branch())));

-- Invitations to the portal and removing accounts: within the branch.
drop policy if exists "branch scope" on public.user_invites;
create policy "branch scope" on public.user_invites as restrictive for all to authenticated
  using ((select public.my_branch()) is null or branch = (select public.my_branch()))
  with check ((select public.my_branch()) is null or branch = (select public.my_branch()));
drop policy if exists "branch scope delete" on public.profiles;
create policy "branch scope delete" on public.profiles as restrictive for delete to authenticated
  using ((select public.my_branch()) is null or branch = (select public.my_branch()));

-- ===================================================== profile safeguards ==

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

-- The organisation always keeps at least one active head-office administrator.
create or replace function public.guard_last_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare others int;
begin
  if old.role = 'maamule' and old.is_active and old.branch is null
     and (tg_op = 'DELETE' or new.role <> 'maamule' or not new.is_active or new.branch is not null) then
    select count(*) into others from public.profiles
     where role = 'maamule' and is_active and branch is null and id <> old.id;
    if others = 0 then
      raise exception 'Kani waa maamulaha keliya ee guud (xafiiska dhexe) ee firfircoon. Marka hore maamule guud kale samee.'
        using errcode = '42501';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end; $$;

drop trigger if exists profiles_guard_last_admin on public.profiles;
create trigger profiles_guard_last_admin before delete or update of role, is_active, branch on public.profiles
  for each row execute function public.guard_last_admin();

-- New sign-ups may say which country they live in (members only; grants nothing).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  nm text := left(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), 120);
  ph text := left(btrim(coalesce(new.raw_user_meta_data ->> 'phone', '')), 32);
  ct text := upper(btrim(coalesce(new.raw_user_meta_data ->> 'country', '')));
begin
  if char_length(nm) < 2 then nm := left(split_part(coalesce(new.email, 'xubin'), '@', 1), 120); end if;
  if char_length(nm) < 2 then nm := 'Xubin'; end if;
  if char_length(regexp_replace(ph, '\D', '', 'g')) < 7 then ph := null; end if;

  insert into public.profiles (id, full_name, phone, role, branch)
  values (new.id, nm, ph, 'xubin',  -- the role is never taken from user input
          (select c.code from public.countries c where c.code = ct and c.is_active))
  on conflict (id) do nothing;

  -- Bookkeeping only: mark an invite as taken up. Grants nothing.
  update public.user_invites set used_at = now()
   where email = lower(btrim(coalesce(new.email, ''))) and used_at is null;
  return new;
end; $$;

-- ============================================================ audit log ==
-- Same as before, plus the country of the row, so a branch reads its own log.

create or replace function public.write_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  who      uuid := (select auth.uid());
  who_name text;
  upd      boolean := (tg_op = 'UPDATE');
  verb     text;
  what     text;
  line     text;
  r        record;
begin
  -- PL/pgSQL does not promise short-circuit AND, so NEW is only ever read
  -- inside an explicit 'if upd' block: on a DELETE it is null.
  if tg_op = 'DELETE' then r := old; verb := 'tirtiray';
  elsif tg_op = 'INSERT' then r := new; verb := 'abuuray';
  else r := new; verb := 'wax ka bedelay';
  end if;

  if tg_table_name = 'campaigns' then
    what := 'olole';
    line := r.title;
    if upd then
      if new.status is distinct from old.status then
        verb := case new.status when 'xiran' then 'xiray' when 'furan' then 'furay' else verb end;
      elsif new.ends_on is distinct from old.ends_on then
        verb := 'kordhiyay muddada';
        line := r.title || ' → ' || coalesce(new.ends_on::text, 'xad la''aan');
      end if;
    end if;

  elsif tg_table_name = 'contributions' then
    what := 'tabaruc';
    line := r.donor_name || ' · ' || r.amount::text || ' ' || r.currency || ' · ' || r.fund::text;

  elsif tg_table_name = 'expenses' then
    what := 'kharash';
    line := r.title || ' · ' || r.amount::text || ' ' || r.currency;
    if upd then
      if new.status is distinct from old.status then
        verb := case new.status
                  when 'la ansixiyay' then 'ansixiyay'
                  when 'la diiday'    then 'diiday'
                  when 'la gudbiyay'  then 'u gudbiyay ansixin'
                  else verb end;
      end if;
    end if;

  elsif tg_table_name = 'beneficiaries' then
    -- No name in the log line: the log is read more widely than the record.
    what := 'ka faa''iidayste';
    line := coalesce(r.village, '—') || case when r.household_size is not null
              then ' · qoys ' || r.household_size::text else '' end;

  elsif tg_table_name = 'profiles' then
    if not upd then return null; end if;          -- sign-ups are not log events
    if new.role is not distinct from old.role
       and new.is_active is not distinct from old.is_active
       and new.branch is not distinct from old.branch then
      return null;                                -- only role, access and branch changes
    end if;
    what := 'isticmaale';
    if new.is_active is distinct from old.is_active then
      verb := case when new.is_active then 'dib u furay' else 'joojiyay' end;
    elsif new.role is distinct from old.role then
      verb := 'bedelay doorka';
    else
      verb := 'bedelay laanta';
    end if;
    line := r.full_name || ' → ' || new.role::text || coalesce(' · ' || new.branch, ' · xafiiska dhexe');

  elsif tg_table_name = 'wells' then
    what := 'ceel';
    line := r.name;
    if upd then
      if new.is_approved and not old.is_approved then verb := 'ansixiyay'; end if;
    end if;

  elsif tg_table_name = 'campaign_updates' then
    -- Nested ifs again: r has no "kind" for the other tables.
    what := 'war';
    if r.kind = 'dhammays' then what := 'caddayn'; end if;
    line := r.title;
    if upd then
      if new.confirmed_by is not null and old.confirmed_by is null then
        verb := 'xaqiijiyay';
      elsif new.is_published and not old.is_published then
        verb := 'daabacay';
      end if;
    end if;

  elsif tg_table_name = 'members' then
    what := 'xubin';
    line := r.full_name || ' · ' || r.monthly_amount::text || ' ' || r.currency || '/bil';
    if upd then
      if new.is_active is distinct from old.is_active then
        verb := case when new.is_active then 'dib u furay' else 'joojiyay' end;
      end if;
    end if;

  elsif tg_table_name = 'campaign_matches' then
    what := 'isku-dhig';
    line := r.sponsor_name || ' · ilaa ' || r.cap::text;
    if upd then
      if new.is_active is distinct from old.is_active then
        verb := case when new.is_active then 'furay' else 'xiray' end;
      end if;
    end if;

  elsif tg_table_name = 'help_requests' then
    -- No name or phone in the log line: the log is read more widely than the case.
    what := 'codsi caawimaad';
    line := r.ref_code || ' · ' || r.category || ' · ' || coalesce(r.village, '—');
    if upd then
      if new.status is distinct from old.status then
        verb := case new.status when 'la ansixiyay' then 'ansixiyay' when 'la diiday' then 'diiday'
                  when 'la caawiyay' then 'caawiyay' when 'la xiray' then 'xiray' when 'la eegayaa' then 'bilaabay eegidda' else verb end;
      end if;
    end if;

  elsif tg_table_name = 'money_accounts' then
    what := 'akoon lacageed';
    line := r.name || ' · ' || r.currency;

  elsif tg_table_name = 'account_transfers' then
    what := 'wareejin';
    line := r.amount::text || case when r.fee > 0 then ' (+' || r.fee::text || ' kharash)' else '' end;

  elsif tg_table_name = 'account_checks' then
    what := 'hubin xisaabeed';
    line := 'dhab ' || r.actual_balance::text || ' · diiwaan ' || r.expected_balance::text
            || ' · farqi ' || (r.actual_balance - r.expected_balance)::text;

  elsif tg_table_name = 'closed_periods' then
    what := 'bil';
    verb := case when tg_op = 'DELETE' then 'dib u furay' else 'xiray' end;
    line := to_char(r.month, 'YYYY-MM');

  elsif tg_table_name = 'fundraisers' then
    what := 'bog shakhsi';
    line := r.display_name || ' · ' || r.title;
    if upd then
      if new.status is distinct from old.status then
        verb := case new.status when 'la ansixiyay' then 'ansixiyay' when 'la diiday' then 'diiday' when 'la xiray' then 'xiray' else verb end;
      end if;
    end if;
  end if;

  select full_name into who_name from public.profiles where id = who;

  -- A payment the gateway confirmed was recorded by no person: say so.
  -- (Nested, because r has no "source" column for the other tables.)
  if tg_table_name = 'contributions' then
    if r.source = 'waafipay' and who is null then
      who_name := 'WaafiPay';
    end if;
  end if;

  insert into public.audit_log (actor, actor_name, action, entity, record_id, summary, country)
  values (who, coalesce(who_name, case when who is null then 'Dadweyne / nidaamka' else 'Isticmaale' end),
          verb, what, r.id, line,
          to_jsonb(r) ->> (case when tg_table_name = 'profiles' then 'branch' else 'country' end));
  return null;
end;
$$;

-- ======================================================= public forms ==
-- The help-request and volunteer forms now say which country the person is in.

drop function if exists public.submit_help_request(text, text, text, text, text, text, int, text, boolean, boolean, text, text, text, text);
create or replace function public.submit_help_request(
  p_full_name text, p_phone text, p_village text, p_district text, p_category text, p_urgency text,
  p_household_size integer, p_description text, p_for_someone_else boolean, p_consent boolean,
  p_subject_name text default null, p_relation text default null, p_contact_pref text default 'wac',
  p_email text default null, p_country text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  ref    text;
  n      int;
  digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  pkey   text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 9);
  other  boolean := coalesce(p_for_someone_else, false);
  mail   text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  ctry   text := (select c.code from public.countries c where c.code = upper(btrim(coalesce(p_country, ''))) and c.is_active);
begin
  if not coalesce(p_consent, false) then
    raise exception 'Oggolaanshaha waa qasab.' using errcode = '22023';
  end if;
  if char_length(digits) not between 7 and 15 then
    raise exception 'Lambarka taleefanku sax ma aha.' using errcode = '22023';
  end if;
  if other and char_length(btrim(coalesce(p_subject_name, ''))) < 2 then
    raise exception 'Geli magaca qofka caawimaadda u baahan.' using errcode = '22023';
  end if;
  if mail is not null and mail !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Iimaylku sax ma aha.' using errcode = '22023';
  end if;

  -- The same request again (double tap, retry after a dropped connection).
  select h.ref_code into ref from public.help_requests h
   where h.phone_key = pkey and h.category = p_category
     and btrim(h.description) = btrim(coalesce(p_description, ''))
     and h.created_at > now() - interval '30 minutes'
   order by h.created_at desc limit 1;
  if ref is not null then return ref; end if;

  select count(*) into n from public.help_requests h where h.phone_key = pkey and h.created_at > now() - interval '1 hour';
  if n >= 3 then
    raise exception 'Taleefankan saacaddan waxaa looga diray codsiyo badan. Haddii ay degdeg tahay, nala soo xiriir.' using errcode = '54000';
  end if;
  select count(*) into n from public.help_requests h where h.created_at > now() - interval '10 minutes';
  if n >= 60 then
    raise exception 'Codsiyo badan ayaa hadda yimid. Fadlan isku day dhowr daqiiqo kadib.' using errcode = '54000';
  end if;

  loop
    ref := 'CC-' || upper(substr(md5(gen_random_uuid()::text), 1, 6));
    exit when not exists (select 1 from public.help_requests where ref_code = ref);
  end loop;

  insert into public.help_requests (ref_code, full_name, phone, village, district, category, urgency, household_size,
                                    description, for_someone_else, subject_name, relation, contact_pref, email, country)
  values (ref, btrim(p_full_name), btrim(p_phone), nullif(btrim(p_village), ''), nullif(btrim(p_district), ''),
          p_category, coalesce(nullif(p_urgency, ''), 'caadi'), p_household_size, btrim(p_description), other,
          case when other then btrim(p_subject_name) end,
          case when other then nullif(btrim(coalesce(p_relation, '')), '') end,
          coalesce(nullif(p_contact_pref, ''), 'wac'), mail, ctry);
  return ref;
end; $$;

revoke all on function public.submit_help_request(text, text, text, text, text, text, int, text, boolean, boolean, text, text, text, text, text) from public;
grant execute on function public.submit_help_request(text, text, text, text, text, text, int, text, boolean, boolean, text, text, text, text, text)
  to anon, authenticated, service_role;

drop function if exists public.submit_volunteer(text, text, text, text, text[], text[], text, boolean);
create or replace function public.submit_volunteer(
  p_full_name text, p_phone text, p_email text, p_area text, p_skills text[], p_availability text[],
  p_note text, p_consent boolean, p_country text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  pkey   text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 9);
  mail   text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  ctry   text := (select c.code from public.countries c where c.code = upper(btrim(coalesce(p_country, ''))) and c.is_active);
  n int;
  vid uuid;
begin
  if not coalesce(p_consent, false) then raise exception 'Oggolaanshaha waa qasab.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_full_name, ''))) < 2 then raise exception 'Geli magacaaga.' using errcode = '22023'; end if;
  if char_length(digits) not between 7 and 15 then raise exception 'Lambarka taleefanku sax ma aha.' using errcode = '22023'; end if;
  if mail is not null and mail !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Iimaylku sax ma aha.' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_skills), 0) = 0 then raise exception 'Dooro ugu yaraan hal xirfad.' using errcode = '22023'; end if;

  -- Signing up twice updates the first sign-up instead of making a second.
  select id into vid from public.volunteers where phone_key = pkey and status <> 'joogsaday' order by created_at desc limit 1;
  if vid is not null then
    update public.volunteers set full_name = btrim(p_full_name), email = coalesce(mail, email), area = nullif(btrim(coalesce(p_area, '')), ''),
      skills = p_skills[1:12], availability = (coalesce(p_availability, '{}'::text[]))[1:6], note = nullif(btrim(coalesce(p_note, '')), ''),
      country = coalesce(ctry, country)
    where id = vid;
    return 'la cusboonaysiiyay';
  end if;

  select count(*) into n from public.volunteers where created_at > now() - interval '10 minutes';
  if n >= 30 then raise exception 'Isdiiwaan gelin badan ayaa hadda timid. Isku day dhowr daqiiqo kadib.' using errcode = '54000'; end if;

  insert into public.volunteers (full_name, phone, email, area, skills, availability, note, country)
  values (btrim(p_full_name), btrim(p_phone), mail, nullif(btrim(coalesce(p_area, '')), ''), p_skills[1:12],
          (coalesce(p_availability, '{}'::text[]))[1:6], nullif(btrim(coalesce(p_note, '')), ''), ctry);
  return 'la diiwaan geliyay';
end; $$;

revoke all on function public.submit_volunteer(text, text, text, text, text[], text[], text, boolean, text) from public;
grant execute on function public.submit_volunteer(text, text, text, text, text[], text[], text, boolean, text)
  to anon, authenticated, service_role;

-- ======================================================== public views ==
-- Same columns as before, plus the country at the end.

create or replace view public.campaign_totals as
 SELECT c.id AS campaign_id,
    c.slug,
    c.title,
    c.summary,
    c.description,
    c.category,
    c.status,
    c.currency,
    c.goal_amount,
    c.starts_on,
    c.ends_on,
    c.closed_at,
    c.closed_note,
    c.location,
    c.cover_url,
    c.organiser,
    c.created_at,
    COALESCE(r.total_raised, 0::numeric)::numeric(14,2) AS total_raised,
    COALESCE(r.pledged, 0::numeric)::numeric(14,2) AS total_pledged,
    COALESCE(r.contributor_count, 0::bigint) AS contributor_count,
    r.last_gift_at,
    COALESCE(s.total_spent, 0::numeric)::numeric(14,2) AS total_spent,
    COALESCE(s.expense_count, 0::bigint) AS expense_count,
    COALESCE(r.total_raised, 0::numeric)::numeric(14,2) - COALESCE(s.total_spent, 0::numeric)::numeric(14,2) AS balance,
        CASE
            WHEN c.goal_amount IS NULL OR c.goal_amount = 0::numeric THEN NULL::numeric
            ELSE LEAST(100::numeric, round(COALESCE(r.total_raised, 0::numeric) / c.goal_amount * 100::numeric, 1))
        END AS percent_funded,
        CASE
            WHEN c.ends_on IS NULL THEN NULL::integer
            ELSE GREATEST(0, c.ends_on - CURRENT_DATE)
        END AS days_left,
    c.impact,
    c.country
   FROM public.campaigns c
     LEFT JOIN LATERAL ( SELECT sum(x.amount) FILTER (WHERE x.status = 'la helay'::public.contribution_status) AS total_raised,
            sum(x.amount) FILTER (WHERE x.status = 'ballanqaad'::public.contribution_status) AS pledged,
            count(*) FILTER (WHERE x.status = 'la helay'::public.contribution_status) AS contributor_count,
            max(x.created_at) FILTER (WHERE x.status = 'la helay'::public.contribution_status) AS last_gift_at
           FROM public.contributions x
          WHERE x.campaign_id = c.id) r ON true
     LEFT JOIN LATERAL ( SELECT sum(e.amount) AS total_spent,
            count(*) AS expense_count
           FROM public.expenses e
          WHERE e.campaign_id = c.id AND e.status = 'la ansixiyay'::public.expense_status) s ON true
  WHERE c.is_published;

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
    ca.country
   FROM public.campaign_updates u
     JOIN public.campaigns ca ON ca.id = u.campaign_id
     LEFT JOIN public.profiles au ON au.id = u.created_by
     LEFT JOIN public.profiles cf ON cf.id = u.confirmed_by
  WHERE u.is_published AND ca.is_published;

create or replace view public.fundraisers_public as
 SELECT f.id,
    f.campaign_id,
    ca.slug AS campaign_slug,
    f.slug,
    f.display_name,
    f.title,
    f.story,
    f.goal,
    COALESCE(sum(c.amount) FILTER (WHERE c.status = 'la helay'::public.contribution_status), 0::numeric) AS raised,
    count(c.id) FILTER (WHERE c.status = 'la helay'::public.contribution_status) AS givers,
    f.approved_at,
    ca.country
   FROM public.fundraisers f
     JOIN public.campaigns ca ON ca.id = f.campaign_id
     LEFT JOIN public.contributions c ON c.fundraiser_id = f.id
  WHERE f.status = 'la ansixiyay'::text AND ca.is_published
  GROUP BY f.id, ca.slug, ca.country;
