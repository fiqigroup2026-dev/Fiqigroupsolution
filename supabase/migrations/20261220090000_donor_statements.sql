-- =====================================================================
-- Donor statements: one document per donor per year
--
-- A donor's gifts for a calendar year on one page: every gift with its
-- receipt number, totals per currency (dollars and shillings are never
-- added together), the split by fund, and how much of it was Zakat.
-- It is what a donor needs for their own Zakat accounting, an employer's
-- gift-matching form or an accountant.
--
-- donor_statement(year, tokens, phone) returns it as JSON. Three ways in:
--
--   1. Signed in: the gifts recorded to your account (profile_id), the
--      same rows the contributions policy already lets you read.
--   2. Receipt links: the receipt tokens the browser or phone kept. A
--      token already opens that one receipt for whoever holds the link,
--      so a statement built from tokens shows nothing more than the
--      receipts themselves. As on a receipt, an anonymous gift's name is
--      not shown.
--   3. Staff, by phone number: most donors give over mobile money with no
--      account, so a treasurer or administrator can make the statement
--      for a donor who asks. Matched on the last nine digits, so
--      "+252 61 555 1234" and "0615551234" are the same donor. A branch
--      sees only its own branch's gifts. Every lookup goes in the audit
--      log, with only the last four digits of the number.
--
-- Only received gifts count ('la helay'): pledges and cancelled gifts are
-- not on a statement.
--
-- The name at the top is the account's name when every gift is the
-- caller's own. Otherwise it is the name the gifts were recorded under,
-- and only when they all agree; if they don't, the statement shows the
-- name on each line instead, so it can never put one person's name over
-- someone else's gifts.
-- =====================================================================

create or replace function public.donor_statement(p_year integer, p_tokens uuid[] default '{}', p_phone text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid    uuid := (select auth.uid());
  me     public.profiles;
  staff  boolean := p_phone is not null;
  toks   uuid[] := coalesce(p_tokens[1:200], '{}'::uuid[]);
  tail   text;
  ids    uuid[];
  yrs    integer[];
  names  text[];
  who    text;
  allown boolean;
  n      integer;
  res    jsonb;
begin
  if p_year is null or p_year not between 2000 and 2100 then
    raise exception 'Sannadku waa khalad.' using errcode = '22023';
  end if;

  if staff then
    select * into me from public.profiles where id = uid and is_active;
    if me.id is null or me.role not in ('maamule', 'xisaabiye') then
      raise exception 'Bayaanka bixiye kale waxaa soo saari kara xisaabiyaha ama maamulaha oo keliya.' using errcode = '42501';
    end if;
    tail := right(regexp_replace(p_phone, '\D', '', 'g'), 9);
    if length(tail) < 7 then
      raise exception 'Geli lambarka taleefanka oo dhan.' using errcode = '22023';
    end if;
    select array_agg(c.id) into ids
      from public.contributions c
     where c.status = 'la helay'
       and c.donor_phone is not null
       and right(regexp_replace(c.donor_phone, '\D', '', 'g'), 9) = tail
       and public.branch_ok(c.country);
  else
    select array_agg(c.id) into ids
      from public.contributions c
     where c.status = 'la helay'
       and ((uid is not null and c.profile_id = uid) or c.receipt_token = any (toks));
  end if;
  ids := coalesce(ids, '{}'::uuid[]);

  select array_agg(distinct extract(year from c.received_on)::int order by extract(year from c.received_on)::int desc)
    into yrs
    from public.contributions c
   where c.id = any (ids);

  -- Whose name goes at the top (see the header).
  select bool_and(staff or (uid is not null and c.profile_id = uid)),
         array_agg(distinct lower(btrim(c.donor_name))) filter (where staff or not c.is_anonymous or (uid is not null and c.profile_id = uid)),
         count(*)
    into allown, names, n
    from public.contributions c
   where c.id = any (ids) and extract(year from c.received_on) = p_year;

  if not staff and uid is not null and coalesce(allown, false) then
    select nullif(btrim(p.full_name), '') into who from public.profiles p where p.id = uid;
  end if;
  if who is null and coalesce(array_length(names, 1), 0) = 1 then
    select btrim(c.donor_name) into who
      from public.contributions c
     where c.id = any (ids) and extract(year from c.received_on) = p_year
       and lower(btrim(c.donor_name)) = names[1]
     order by c.received_on desc, c.created_at desc
     limit 1;
  end if;

  with g as (
    select c.received_on, c.receipt_no, c.amount, c.currency, c.fund::text as fund, c.method::text as method,
           c.dedication_kind, c.dedication_name, c.period, ca.title,
           case when staff or not c.is_anonymous or (uid is not null and c.profile_id = uid) then btrim(c.donor_name) end as shown_name
      from public.contributions c
      join public.campaigns ca on ca.id = c.campaign_id
     where c.id = any (ids) and extract(year from c.received_on) = p_year
  )
  select jsonb_build_object(
    'year',   p_year,
    'years',  to_jsonb(coalesce(yrs, '{}'::integer[])),
    'issued', (now() at time zone 'Africa/Mogadishu')::date,
    'org',    (select jsonb_build_object('name', s.org_name, 'address', s.address, 'phone', s.phone) from public.org_settings s where s.id = 1),
    'donor',  jsonb_build_object(
                'name', who,
                'names_differ', who is null and coalesce(array_length(names, 1), 0) > 1,
                'phone_tail', case when staff then right(tail, 4) end),
    'gifts',  coalesce((select jsonb_agg(jsonb_build_object(
                  'receipt_no', 'R-' || to_char(g.received_on, 'YYYY') || '-' || lpad(coalesce(g.receipt_no, 0)::text, 4, '0'),
                  'date', g.received_on, 'campaign', g.title, 'fund', g.fund, 'method', g.method,
                  'amount', g.amount, 'currency', g.currency, 'name', g.shown_name,
                  'dedication_kind', g.dedication_kind, 'dedication_name', g.dedication_name, 'period', g.period)
                order by g.received_on, g.receipt_no) from g), '[]'::jsonb),
    'totals', coalesce((select jsonb_agg(jsonb_build_object('currency', t.currency, 'amount', t.amount, 'n', t.n, 'zakat', t.zakat)
                order by t.currency = 'USD' desc, t.currency)
                from (select g.currency, sum(g.amount) as amount, count(*)::int as n,
                             coalesce(sum(g.amount) filter (where g.fund = 'Zakada'), 0) as zakat
                        from g group by g.currency) t), '[]'::jsonb),
    'funds',  coalesce((select jsonb_agg(jsonb_build_object('currency', t.currency, 'fund', t.fund, 'amount', t.amount, 'n', t.n)
                order by t.currency = 'USD' desc, t.currency, t.amount desc)
                from (select g.currency, g.fund, sum(g.amount) as amount, count(*)::int as n
                        from g group by g.currency, g.fund) t), '[]'::jsonb)
  ) into res;

  if staff then
    insert into public.audit_log (actor, actor_name, action, entity, summary)
    values (me.id, me.full_name, 'soo dejiyay', 'xog',
            'Bayaanka bixiyaha ' || p_year || ' · ••••' || right(tail, 4) || ' · ' || coalesce(n, 0) || ' tabaruc');
  end if;

  return res;
end;
$$;

comment on function public.donor_statement(integer, uuid[], text) is
  'Bayaanka deeqaha sannadka: akoonkaaga, rasiidyadaada, ama (shaqaalaha) lambarka taleefanka bixiyaha';

revoke all on function public.donor_statement(integer, uuid[], text) from public;
grant execute on function public.donor_statement(integer, uuid[], text) to anon, authenticated;
