-- More test accounts for "Switch panel" (owner, 25/12/2026): four customers and two brokers, so that one can sell, one can buy and a third
-- one can help. Only added; the six from Phase 2.9 stay, two of them get a number in their name. Later Parts add theirs in the same way.
DROP INDEX "users_test_role_key";

UPDATE "users" SET "full_name" = "full_name" || ' 1', "updated_at" = now() WHERE "is_test" AND "role" IN ('CUSTOMER', 'BROKER') AND "full_name" IN ('Test Customer', 'Test Broker');

INSERT INTO "users" ("id", "role", "status", "full_name", "email", "email_normalized", "city", "is_test", "updated_at")
SELECT ('01992900-0000-7000-8000-0000000000' || lpad(id::text, 2, '0'))::uuid, r::account_role, 'ACTIVE', 'Test ' || initcap(r) || ' ' || n, lower(r) || n || '@test.aangan.invalid', lower(r) || n || '@test.aangan.invalid', 'Junagadh', true, now()
FROM (VALUES (11, 'CUSTOMER', 2), (12, 'CUSTOMER', 3), (13, 'CUSTOMER', 4), (21, 'BROKER', 2)) AS t(id, r, n);
