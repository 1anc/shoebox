-- The read_page job: fetches a saved page's article for the Reader tab
-- (spec 6.1). Queued by fetch_details once it knows the link is a web page.
alter type public.job_type add value if not exists 'read_page';
