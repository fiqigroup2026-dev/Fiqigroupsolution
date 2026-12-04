/**
 * A throw-away local database for tests: PGlite (Postgres compiled to
 * WebAssembly, runs inside Node) with small stand-ins for the parts of
 * Supabase the migrations use — auth.users / auth.uid() / auth.jwt(),
 * storage.objects, pg_net — then every migration in order.
 *
 *   const { db } = await freshDb(migrationsDir);
 *   await as(db, userId, 'select …');      // as that signed-in user (RLS applies)
 *   await as(db, null, 'select …');        // as the public (anon)
 */
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const BOOT = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role authenticator nologin;
grant anon, authenticated, service_role to postgres;
create schema extensions;
create extension pgcrypto with schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;
create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(), email text, phone text,
  raw_user_meta_data jsonb default '{}'::jsonb, raw_app_meta_data jsonb default '{}'::jsonb,
  email_confirmed_at timestamptz, last_sign_in_at timestamptz, created_at timestamptz default now(), updated_at timestamptz default now()
);
create table auth.mfa_factors (
  id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade,
  status text default 'verified', factor_type text default 'totp', friendly_name text,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create table auth.sessions (
  id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade, provider text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.role() returns text language sql stable as $$ select coalesce(current_setting('request.jwt.claim.role', true), 'anon') $$;
create function auth.email() returns text language sql stable as $$ select auth.jwt() ->> 'email' $$;
grant usage on schema auth to anon, authenticated, service_role;
grant select on auth.users to service_role;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint,
  allowed_mime_types text[], owner uuid, created_at timestamptz default now(), updated_at timestamptz default now());
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id),
  name text, owner uuid, metadata jsonb, created_at timestamptz default now(), updated_at timestamptz default now());
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
create function storage.filename(name text) returns text language sql immutable as $$ select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)] $$;
create function storage.extension(name text) returns text language sql immutable as $$ select reverse(split_part(reverse(name), '.', 1)) $$;
grant usage on schema storage to anon, authenticated, service_role;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
create schema net;
create table net.calls (id bigserial primary key, url text, body jsonb, at timestamptz default now());
create function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb,
  headers jsonb default '{}'::jsonb, timeout_milliseconds int default 1000) returns bigint
  language sql as $$ insert into net.calls (url, body) values (url, body) returning id $$;
grant usage on schema net to anon, authenticated, service_role;
grant all on net.calls to anon, authenticated, service_role;
grant usage on sequence net.calls_id_seq to anon, authenticated, service_role;
grant usage, create on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

/** Supabase-only statements the stand-ins already cover. */
const adapt = (sql) => sql
  .replace(/create extension if not exists pg_net[^;]*;/gi, '')
  .replace(/create extension if not exists pgcrypto[^;]*;/gi, '');

export async function freshDb(dir, { upTo = null, only = null } = {}) {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(BOOT);
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
    .filter((f) => (upTo ? f <= upTo : true)).filter((f) => (only ? only(f) : true));
  for (const f of files) {
    try { await db.exec(adapt(readFileSync(join(dir, f), 'utf8'))); }
    catch (e) { throw new Error(`${f}: ${e.message}${e.position ? ' @' + e.position : ''}`); }
  }
  return { db, files };
}

/** Run SQL as a signed-in user (or anon when uid is null). Returns rows of the last statement. */
export async function as(db, uid, sql, params = [], { aal = 'aal2', role } = {}) {
  const r = role || (uid ? 'authenticated' : 'anon');
  const claims = JSON.stringify(uid ? { sub: uid, role: r, aal } : { role: r });
  await db.exec('begin');
  try {
    await db.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true), set_config('request.jwt.claim.role', $3, true)`, [uid || '', claims, r]);
    await db.exec(`set local role ${r}`);
    const res = await db.query(sql, params);
    await db.exec('commit');
    return res.rows;
  } catch (e) {
    await db.exec('rollback');
    throw e;
  }
}
