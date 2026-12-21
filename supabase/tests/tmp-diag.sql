-- TEMPORARY, read-only (Issue #60). Prints no bookmark data: only sizes,
-- settings, timings and query plans.
\pset pager off
select rolname, rolconfig from pg_roles where rolname in ('authenticated', 'anon', 'service_role', 'authenticator', 'postgres');
select relname, n_live_tup, n_dead_tup, last_autovacuum, last_autoanalyze
from pg_stat_user_tables where schemaname = 'public' order by n_live_tup desc limit 20;
select count(*) as owners_with_bookmarks from (select distinct owner_id from public.bookmarks) o;
select pg_size_pretty(pg_database_size(current_database())) as db_size;
-- Slowest statements since the stats were last reset (text cut short, values are $n placeholders).
select calls, round(mean_exec_time)::int as mean_ms, round(max_exec_time)::int as max_ms,
       left(regexp_replace(query, '\s+', ' ', 'g'), 140) as query
from extensions.pg_stat_statements
where query ilike '%public.%' or query ilike '%category_counts%' or query ilike '%import_category_counts%'
order by max_exec_time desc limit 30;
-- The sidebar's counts as the preview-check user, as the app runs them.
begin;
select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated')::text, true)
from auth.users where email = 'preview-check@shoebox.invalid';
set local role authenticated;
explain (analyze, buffers, timing off) select * from public.category_counts();
explain (analyze, buffers, timing off) select id from public.categories where deleted_at is null;
explain (analyze, buffers, timing off) select count(*) from public.inbox_bookmarks;
explain (analyze, buffers, timing off) select count(*) from public.bookmarks where deleted_at is null and status = 'active';
rollback;
