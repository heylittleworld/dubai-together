-- Dubai Together v7.1. Run once in Supabase SQL Editor.
-- Change only the rate-limit allowlist; do not reset or modify trip data.
-- Idempotent. Abort if the installed function is not the expected version.
begin;
do $migration$
declare
  definition text;
begin
  select pg_catalog.pg_get_functiondef('public.dubai_together_shared(text,text,jsonb)'::regprocedure)
    into definition;
  if pg_catalog.strpos(definition, '(ocr|assistant|files|places):') > 0 then
    return;
  end if;
  if pg_catalog.strpos(definition, '(ocr|assistant|files):') = 0 then
    raise exception 'Unexpected Dubai Together rate-limit allowlist; no changes made';
  end if;
  execute pg_catalog.replace(definition, '(ocr|assistant|files):', '(ocr|assistant|files|places):');
end;
$migration$;
notify pgrst, 'reload schema';
commit;
