\set ON_ERROR_STOP on
set statement_timeout = 0;
vacuum (analyze) public.edit_projects;
vacuum (analyze) public.edit_events;
vacuum (analyze) public.media_assets;
vacuum (analyze) public.media_analyses;
vacuum (analyze) public.generations;
vacuum (analyze) public.jobs;
