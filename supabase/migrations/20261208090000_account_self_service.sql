-- Self-service for members, and "sign out everywhere" for administrators.
--
-- Google Play (User Data policy, account deletion) and Apple both require an
-- app that lets people create an account to let them delete it, from the app
-- and from the web. Members can now:
--   my_data_export()          download everything held about them (JSON)
--   delete_my_account('TIRTIR') delete their account themselves
-- Deleting removes the account, profile, chat messages, groups and phones.
-- Money records are kept for accountability (the gift stays in the public
-- ledger, unlinked from the account) — the privacy policy says so. Staff
-- accounts are removed by an administrator instead, so the organisation can
-- never lose its last administrator by accident.
--
-- admin_sign_out_everywhere(user): ends every session of that person (the
-- refresh tokens go with them; an access token already issued lasts until it
-- expires, at most an hour). Only the server (maamul-isticmaale) may call it.

create or replace function public.my_data_export()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare me uuid := (select auth.uid());
begin
  if me is null then raise exception 'Fadlan soo gal.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'exported_at', now(),
    'organisation', (select s.org_name from public.org_settings s where s.id = 1),
    'account', (select jsonb_build_object('email', u.email, 'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at)
                from auth.users u where u.id = me),
    'profile', (select jsonb_build_object('full_name', p.full_name, 'phone', p.phone, 'role', p.role, 'country', p.branch, 'created_at', p.created_at)
                from public.profiles p where p.id = me),
    'gifts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', c.received_on, 'amount', c.amount, 'currency', c.currency, 'fund', c.fund, 'status', c.status,
               'campaign', ca.title, 'name_shown', case when c.is_anonymous then null else c.donor_name end,
               'receipt', 'R-' || to_char(c.received_on, 'YYYY') || '-' || lpad(c.receipt_no::text, 4, '0'))
             order by c.received_on desc)
      from public.contributions c left join public.campaigns ca on ca.id = c.campaign_id
      where c.profile_id = me), '[]'::jsonb),
    'membership', coalesce((
      select jsonb_agg(jsonb_build_object('name', m.full_name, 'monthly', m.monthly_amount, 'currency', m.currency, 'joined', m.joined_on, 'active', m.is_active))
      from public.members m where m.profile_id = me), '[]'::jsonb),
    'groups', coalesce((
      select jsonb_agg(coalesce(t.name, t.kind)) from public.chat_members cm join public.chat_threads t on t.id = cm.thread_id where cm.user_id = me), '[]'::jsonb),
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('at', x.created_at, 'conversation', x.thread_id, 'text', x.body) order by x.created_at desc)
      from (select m.created_at, m.thread_id, m.body from public.chat_messages m
            where m.author = me and m.deleted_at is null order by m.created_at desc limit 2000) x), '[]'::jsonb),
    'notification_phones', (select count(*) from public.push_devices d where d.profile_id = me and d.disabled_at is null)
  );
end; $$;

create or replace function public.delete_my_account(p_confirm text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me   uuid := (select auth.uid());
  r    public.user_role;
  mail text;
begin
  if me is null then raise exception 'Fadlan soo gal.' using errcode = '42501'; end if;
  if upper(btrim(coalesce(p_confirm, ''))) not in ('TIRTIR', 'DELETE') then
    raise exception 'Qor TIRTIR si aad u xaqiijiso.' using errcode = '22023';
  end if;
  select p.role into r from public.profiles p where p.id = me;
  if r in ('maamule', 'xisaabiye', 'guddi') then
    raise exception 'Akoonka shaqaalaha waxaa tirtira maamule kale — la xiriir maamulaha.' using errcode = '42501';
  end if;
  select u.email into mail from auth.users u where u.id = me;

  delete from public.chat_messages where author = me;
  delete from public.push_devices where profile_id = me;
  delete from public.user_invites where email = lower(coalesce(mail, ''));
  insert into public.audit_log (actor, actor_name, action, entity, record_id, summary)
  values (null, 'Xubin', 'tirtiray akoonkiisa', 'isticmaale', me, 'Xubin ayaa iskiis u tirtiray akoonkiisa (app ama website)');
  -- The profile, chat membership and blocks go with the account (on delete cascade);
  -- money records keep their amounts and lose the link (on delete set null).
  delete from auth.users where id = me;
  return true;
end; $$;

create or replace function public.admin_sign_out_everywhere(p_user uuid)
returns int
language sql
security definer
set search_path = ''
as $$
  with gone as (delete from auth.sessions where user_id = p_user returning 1)
  select count(*)::int from gone;
$$;

revoke all on function public.my_data_export() from public, anon;
revoke all on function public.delete_my_account(text) from public, anon;
revoke all on function public.admin_sign_out_everywhere(uuid) from public, anon, authenticated;
grant execute on function public.my_data_export() to authenticated;
grant execute on function public.delete_my_account(text) to authenticated;
grant execute on function public.admin_sign_out_everywhere(uuid) to service_role;
