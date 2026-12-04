-- =============================================================================
-- Fix: matched gifts were invisible to the public.
--
-- 20261126 (security hardening) revoked EXECUTE on match_used() from everyone,
-- reasoning that campaign_matches_public "runs as its owner". That is true for
-- the tables a view reads, but NOT for functions: PostgreSQL checks EXECUTE on
-- a function called inside a view against the person reading the view. Since
-- then every `select *` on campaign_matches_public by a visitor (website
-- campaign page, app) failed with "permission denied for function match_used"
-- — even when there were no matches — so no "your gift is doubled" banner
-- could ever show.
--
-- match_used() only returns how much of a public match has been used, which
-- the view publishes anyway; reading it is harmless. Allow it again.
-- =============================================================================
grant execute on function public.match_used(uuid) to anon, authenticated;

comment on function public.match_used(uuid) is
  'Inta ballanqaadka labanlaabka laga isticmaalay — waxaa akhriya campaign_matches_public (akhristaha ayaa u baahan EXECUTE)';
