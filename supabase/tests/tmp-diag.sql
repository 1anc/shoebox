-- TEMPORARY, read-only (Issue #60): why lists are sometimes slow on staging.
-- Prints only sizes, statistics, timings and query plans, no bookmark data.
\pset pager off
select relname, n_live_tup, n_dead_tup, last_autoanalyze from pg_stat_user_tables
where schemaname = 'public' and relname in ('bookmarks','bookmark_categories','bookmark_tags','categories','jobs','activity_events') order by 1;
select count(*) as owners, max(n) as biggest, min(n) as smallest from (select owner_id, count(*) n from public.bookmarks group by 1) o;
select tablename, attname, n_distinct from pg_stats where schemaname='public' and attname='owner_id' and tablename in ('bookmarks','bookmark_categories');
select calls, round(mean_exec_time)::int as mean_ms, round(max_exec_time)::int as max_ms,
       round(shared_blks_read::numeric / greatest(calls,1)) as reads_per_call,
       left(regexp_replace(query, '\s+', ' ', 'g'), 120) as query
from extensions.pg_stat_statements
where query ilike '%filter_bookmarks%' or query ilike '%category_counts%' or query ilike '%inbox_bookmarks%'
   or query ilike '%from "public"."bookmarks"%' or query ilike '%tag_counts%' or query ilike '%record_open%'
order by mean_exec_time desc limit 25;
begin;
select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated')::text, true)
from auth.users where email = 'preview-check@shoebox.invalid';
set local role authenticated;
explain (analyze, buffers, timing off) select count(*) from public.filter_bookmarks('{"place":"library","favorite":true}', '', 'newest', '', 200);
explain (analyze, buffers, timing off) select count(*) from public.filter_bookmarks('{"place":"library","favorite":true}', '', 'newest', '', 200);
explain (analyze, buffers, timing off) select * from public.category_counts();
explain (analyze, buffers, timing off) select count(*) from public.inbox_bookmarks;
explain (analyze, buffers, timing off) select count(*) from public.bookmarks where deleted_at is null and status = 'active';
explain (analyze, buffers, timing off) select id from public.bookmarks where deleted_at is null and status = 'active' order by saved_at desc limit 200;
rollback;
