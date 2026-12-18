\pset format unaligned
\pset tuples_only on
set search_path = public;
select 'dem|'||n.nspname||'.'||c.relname||'|'||(xpath('/row/c/text()', query_to_xml(format('select count(*) c from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where c.relkind='r' and (n.nspname='public' or (n.nspname='auth' and c.relname in ('users','identities','one_time_tokens'))) order by 1;
select 'quyen_ham|'||p.oid::regprocedure||'|'||p.prosecdef||'|'||pg_get_userbyid(p.proowner)||'|'||coalesce((select string_agg(x::text, ',' order by x::text) from unnest(p.proacl) x),'mac-dinh')
  from pg_proc p where p.pronamespace='public'::regnamespace order by 1;
select 'quyen_bang|'||c.oid::regclass||'|'||c.relrowsecurity||'|'||coalesce((select string_agg(x::text, ',' order by x::text) from unnest(c.relacl) x),'mac-dinh')
  from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('r','v','S') order by 1;
select 'policy|'||tablename||'|'||policyname||'|'||cmd||'|'||roles::text||'|'||md5(coalesce(qual,'')||coalesce(with_check,'')) from pg_policies where schemaname='public' order by 1;
select 'trigger|'||count(*) from pg_trigger where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace='public'::regnamespace);
