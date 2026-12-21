-- TEMPORARY, read-only (Issue #60). Prints no bookmark data: only timings.
\pset pager off
show track_functions;
select calls, round(mean_exec_time)::int as mean_ms, round(max_exec_time)::int as max_ms,
       round(stddev_exec_time)::int as sd_ms,
       coalesce(substring(query from '"public"\."([a-z_]+)"\('),
                left(regexp_replace(query, '\s+', ' ', 'g'), 100)) as what
from extensions.pg_stat_statements
where query ilike '%public%'
order by mean_exec_time * calls desc limit 25;
select funcname, calls, round(total_time / greatest(calls, 1))::int as mean_ms
from pg_stat_user_functions where schemaname = 'public' order by total_time desc limit 15;
select now() - pg_postmaster_start_time() as up_for, stats_reset from pg_stat_statements_info, pg_stat_database where datname = current_database();
