-- Phase 11.2 (P1 Plan, DECISIONS.md "Part 11 Payment"): which features a plan has stands in what was bought (`subscriptions.terms` -> 'features'; not there = all).
-- Nothing changes for a real member: only the five test accounts of 11.1 get the features of their smallest plan, so that a locked page can be tried.
ALTER TABLE "subscriptions" DISABLE TRIGGER "subscriptions_guard";
UPDATE "subscriptions" s SET "terms" = jsonb_set(s."terms", '{features}', f.features::jsonb)
FROM (VALUES
  ('01992900-0000-7000-8000-000000000014', '["requirements","homeSetup","loan","papers"]'),
  ('01992900-0000-7000-8000-000000000026', '["customers","diary"]'),
  ('01992900-0000-7000-8000-000000000037', '["team","locker"]'),
  ('01992900-0000-7000-8000-000000000045', '["find","requirements","land","locker"]'),
  ('01992900-0000-7000-8000-000000000056', '[]')
) AS f(id, features)
WHERE s."user_id" = f.id::uuid AND s."is_test";
ALTER TABLE "subscriptions" ENABLE TRIGGER "subscriptions_guard";
