-- Records on one page of a list, remembered per member (V5-35, owner 22 Dec). Plain SQL: same on Supabase and plain
-- PostgreSQL. New nullable column (null = 20), so the running old version keeps working during the deploy (V5-19).
ALTER TABLE "users" ADD COLUMN "rows_per_page" SMALLINT
  CONSTRAINT "users_rows_per_page_check" CHECK ("rows_per_page" IN (10, 20, 50, 100));
