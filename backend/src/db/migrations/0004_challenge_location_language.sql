ALTER TABLE "challenges" ADD COLUMN "country_code" text;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "place" text;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "language" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
CREATE INDEX "challenge_country_idx" ON "challenges" USING btree ("country_code");--> statement-breakpoint
CREATE INDEX "challenge_language_idx" ON "challenges" USING btree ("language");