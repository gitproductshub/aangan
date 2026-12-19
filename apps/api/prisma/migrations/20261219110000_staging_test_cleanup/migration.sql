-- One-time clean-up, owner OK 19 Dec 2026 ("sirf test link, live par kuch nahi"). There is no live database yet, so this
-- only touches the owner's own test accounts on staging; on any new database (live later) it changes nothing.
-- Test accounts the owner deleted (CLOSED) or locked himself (SUSPENDED + LOCKED_BY_MEMBER) give their email and phone
-- back, so the same email / number can be tested again. Done the way the future final delete works (owner decision
-- 19 Dec): personal data removed, the row stays for the records that must stay (consents and audit log are append-only),
-- the demo memory (demo_grants) stays, so a business role gets no second demo. Super Admin and staff are never touched.
-- Plain SQL: runs the same on Supabase and plain PostgreSQL.
-- Every step picks the same accounts; the users row itself changes last (statements run one by one).
DELETE FROM retired_emails WHERE user_id IN (SELECT id FROM users WHERE role NOT IN ('SUPER_ADMIN', 'STAFF')
    AND (status = 'CLOSED' OR (status = 'SUSPENDED' AND 'LOCKED_BY_MEMBER' = ANY (review_flags::text[]))));
DELETE FROM devices WHERE user_id IN (SELECT id FROM users WHERE role NOT IN ('SUPER_ADMIN', 'STAFF')
    AND (status = 'CLOSED' OR (status = 'SUSPENDED' AND 'LOCKED_BY_MEMBER' = ANY (review_flags::text[]))));
UPDATE account_requests SET status = 'DONE', handled_at = CURRENT_TIMESTAMP
  WHERE status = 'OPEN' AND kind = 'ACCOUNT_DELETE' AND user_id IN (SELECT id FROM users WHERE role NOT IN ('SUPER_ADMIN', 'STAFF')
    AND (status = 'CLOSED' OR (status = 'SUSPENDED' AND 'LOCKED_BY_MEMBER' = ANY (review_flags::text[]))));

INSERT INTO audit_logs (id, actor_user_id, actor_role, action, entity_type, entity_id, details, created_at)
  SELECT gen_random_uuid(), NULL, NULL, 'system.test_account_cleared', 'user', id::text,
         '{"reason":"owner OK 19 Dec: staging test accounts (deleted / locked) give back email and phone"}'::jsonb,
         CURRENT_TIMESTAMP
  FROM users WHERE role NOT IN ('SUPER_ADMIN', 'STAFF')
    AND (status = 'CLOSED' OR (status = 'SUSPENDED' AND 'LOCKED_BY_MEMBER' = ANY (review_flags::text[])));

UPDATE users SET
  status = 'CLOSED',
  review_flags = array_remove(review_flags, 'LOCKED_BY_MEMBER'),
  full_name = 'Removed test account',
  email = 'removed-' || id || '@aangan.invalid',
  email_normalized = 'removed-' || id || '@aangan.invalid',
  phone_hash = NULL,
  phone_encrypted = NULL,
  google_subject_hash = NULL,
  city = NULL,
  two_factor_secret_encrypted = NULL,
  updated_at = CURRENT_TIMESTAMP
WHERE role NOT IN ('SUPER_ADMIN', 'STAFF')
    AND (status = 'CLOSED' OR (status = 'SUSPENDED' AND 'LOCKED_BY_MEMBER' = ANY (review_flags::text[])))
  AND email_normalized NOT LIKE 'removed-%@aangan.invalid';
