-- Phase 10.14: "Leads" on the dashboard and "Download data" read by the day something was made.
CREATE INDEX "enquiries_created_at_idx" ON "enquiries"("created_at");
CREATE INDEX "listings_created_at_idx" ON "listings"("created_at");
CREATE INDEX "agreements_created_at_idx" ON "agreements"("created_at");
CREATE INDEX "complaints_created_at_idx" ON "complaints"("created_at");
