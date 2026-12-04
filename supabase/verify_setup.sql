-- Read-only checks to run in Supabase SQL Editor after 0001_initial_schema.sql.

-- 1. Verify tables exist and RLS is enabled (expect 4 rows with rowsecurity = true).
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('profiles', 'wallets', 'categories', 'transactions')
ORDER BY tablename;

-- 2. Verify custom enum types exist (expect 3 rows).
SELECT t.typname AS enum_name,
       string_agg(e.enumlabel, ', ' ORDER BY e.enumsortorder) AS values
FROM pg_type t
JOIN pg_namespace n ON n.oid = t.typnamespace
JOIN pg_enum e ON e.enumtypid = t.oid
WHERE n.nspname = 'public'
  AND t.typname IN ('wallet_type', 'category_type', 'transaction_type')
GROUP BY t.typname
ORDER BY t.typname;

-- 3. Verify triggers exist on public tables and auth.users (expect 8 rows).
SELECT n.nspname AS schema_name,
       c.relname AS table_name,
       t.tgname AS trigger_name
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE NOT t.tgisinternal
  AND (
    (n.nspname = 'public' AND c.relname IN ('profiles', 'wallets', 'categories', 'transactions'))
    OR (n.nspname = 'auth' AND c.relname = 'users' AND t.tgname = 'on_auth_user_created')
  )
ORDER BY n.nspname, c.relname, t.tgname;

-- 4. Verify analytics RPC functions exist (expect 3 rows).
SELECT p.proname AS function_name,
       pg_get_function_identity_arguments(p.oid) AS arguments
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'get_monthly_summary',
    'get_monthly_cashflow_trend',
    'get_monthly_category_breakdown'
  )
ORDER BY p.proname;

-- 5. Verify Realtime publication includes wallets and transactions (expect 2 rows).
SELECT schemaname, tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime'
  AND schemaname = 'public'
  AND tablename IN ('wallets', 'transactions')
ORDER BY tablename;
