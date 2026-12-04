-- =============================================================================
-- One public summary of the work, read by the website AND the app, so that
-- whatever staff change in the portal shows the same numbers everywhere.
--
-- public_impact() — aggregates only (no names, no phones):
--   money        raised, spent, number of gifts (USD; shillings left out)
--   projects     by phase — upcoming (published, open, not started yet),
--                ongoing (open and started), completed (closed)
--   proof        completed-work proofs and news posts published, wells in
--                the public register, countries the projects are in
--   people       households reached (beneficiaries), help requests answered,
--                volunteers signed up, events coming up
--   months       money in and out for the last 12 months
--   causes       approved spending by kind of project
-- The phase rule is the same one the website, app and portal use.
-- =============================================================================

/** A campaign's phase: 'upcoming' | 'ongoing' | 'completed' | 'draft' — by today's date in Mogadishu. */
create or replace function public.campaign_phase(p_status text, p_published boolean, p_starts date)
returns text language sql stable as $$
  select case
    when not coalesce(p_published, false) or p_status = 'qabyo' then 'draft'
    when p_status = 'xiran' then 'completed'
    when p_starts is not null and p_starts > (now() at time zone 'Africa/Mogadishu')::date then 'upcoming'
    else 'ongoing' end
$$;
grant execute on function public.campaign_phase(text, boolean, date) to anon, authenticated;

create or replace function public.public_impact()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with camps as (
    select c.id, c.category, c.country, public.campaign_phase(c.status::text, c.is_published, c.starts_on) as phase
    from public.campaigns c where c.is_published
  ),
  gifts as (
    select g.amount, g.received_on from public.contributions g
    join camps on camps.id = g.campaign_id
    where g.status = 'la helay' and g.currency = 'USD'
  ),
  spends as (
    select e.amount, e.spent_on, camps.category from public.expenses e
    join camps on camps.id = e.campaign_id
    where e.status = 'la ansixiyay' and e.currency = 'USD'
  ),
  months as (
    select to_char(m, 'YYYY-MM') as month,
           coalesce((select sum(amount) from gifts where date_trunc('month', received_on) = m), 0) as raised,
           coalesce((select sum(amount) from spends where date_trunc('month', spent_on) = m), 0) as spent
    from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') as m
  )
  select jsonb_build_object(
    'raised',   coalesce((select sum(amount) from gifts), 0),
    'spent',    coalesce((select sum(amount) from spends), 0),
    'gifts',    (select count(*) from gifts),
    'projects', jsonb_build_object(
                  'upcoming',  (select count(*) from camps where phase = 'upcoming'),
                  'ongoing',   (select count(*) from camps where phase = 'ongoing'),
                  'completed', (select count(*) from camps where phase = 'completed')),
    'proofs',   (select count(*) from public.campaign_updates u join camps on camps.id = u.campaign_id where u.is_published and u.kind = 'dhammays'),
    'news',     (select count(*) from public.campaign_updates u join camps on camps.id = u.campaign_id where u.is_published),
    'wells',    (select count(*) from public.wells w where w.is_approved),
    'countries',(select count(distinct country) from camps where country is not null),
    'households', (select count(*) from public.beneficiaries),
    'people',   coalesce((select sum(coalesce(household_size, 1)) from public.beneficiaries), 0),
    'helped',   (select count(*) from public.help_requests h where h.status = 'la caawiyay'),
    'volunteers', (select count(*) from public.volunteers),
    'events_upcoming', (select count(*) from public.events ev where ev.is_published and ev.starts_at > now()),
    'months',   (select coalesce(jsonb_agg(jsonb_build_object('month', month, 'raised', raised, 'spent', spent) order by month), '[]'::jsonb) from months),
    'causes',   (select coalesce(jsonb_agg(jsonb_build_object('category', category, 'spent', total) order by total desc), '[]'::jsonb)
                 from (select coalesce(category, 'Kale') as category, sum(amount) as total from spends group by 1) x),
    'updated_at', now()
  )
$$;
revoke all on function public.public_impact() from public;
grant execute on function public.public_impact() to anon, authenticated;
comment on function public.public_impact() is
  'Soo koobidda shaqada (lacag, mashaariic: soo socda / socda / la dhammeeyay, caddaymo, ceelal, dad) — isku mid website-ka iyo app-ka';
