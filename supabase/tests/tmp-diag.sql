-- TEMPORARY, read-only: why did loading Trash hit the statement timeout?
\timing on
select count(*) as bookmarks_total, count(*) filter (where deleted_at is not null) as in_trash,
  count(distinct owner_id) as owners, pg_size_pretty(pg_total_relation_size('public.bookmarks')) as size,
  pg_size_pretty(pg_relation_size('public.bookmarks')) as heap
from public.bookmarks;
select n_live_tup, n_dead_tup, last_autovacuum, last_autoanalyze from pg_stat_user_tables where relname = 'bookmarks';
select calls, round(mean_exec_time::numeric,1) mean_ms, round(max_exec_time::numeric,1) max_ms, left(regexp_replace(query,'\s+',' ','g'),160) q
from extensions.pg_stat_statements where query ilike '%from "public"."bookmarks"%deleted_at%is not null%' or query ilike '%bookmarks%deleted_at is not null%'
order by max_exec_time desc limit 12;
select calls, round(mean_exec_time::numeric,1) mean_ms, round(max_exec_time::numeric,1) max_ms, left(regexp_replace(query,'\s+',' ','g'),120) q
from extensions.pg_stat_statements where max_exec_time > 5000 order by max_exec_time desc limit 15;
begin;
select set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where email = 'preview-check@shoebox.invalid'))::text, true);
set local role authenticated;
explain (analyze, buffers) select id, title, url, type, site_name, deleted_at from public.bookmarks where deleted_at is not null order by deleted_at desc limit 500;
explain (analyze, buffers) select count(*) from public.bookmarks where deleted_at is not null;
rollback;
