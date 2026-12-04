CREATE TABLE "challenge_follows" (
	"user_id" integer NOT NULL,
	"challenge_id" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "challenge_follows_user_id_challenge_id_pk" PRIMARY KEY("user_id","challenge_id")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "email_notifications" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "challenge_follows" ADD CONSTRAINT "challenge_follows_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "challenge_follows" ADD CONSTRAINT "challenge_follows_challenge_id_challenges_id_fk" FOREIGN KEY ("challenge_id") REFERENCES "public"."challenges"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "challenge_follows_challenge_idx" ON "challenge_follows" USING btree ("challenge_id");--> statement-breakpoint
INSERT INTO "challenge_follows" ("user_id", "challenge_id") SELECT "creator_id", "id" FROM "challenges" WHERE "creator_id" IS NOT NULL ON CONFLICT DO NOTHING;