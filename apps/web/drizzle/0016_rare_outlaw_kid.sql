CREATE TABLE "hook_repository_sources" (
	"slug" text PRIMARY KEY NOT NULL,
	"hook_id" text NOT NULL,
	"commit" text NOT NULL,
	"synced_by" text NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hook_repository_sources_hook_id_unique" UNIQUE("hook_id")
);
--> statement-breakpoint
ALTER TABLE "hook_repository_sources" ADD CONSTRAINT "hook_repository_sources_hook_id_hook_listings_id_fk" FOREIGN KEY ("hook_id") REFERENCES "public"."hook_listings"("id") ON DELETE cascade ON UPDATE no action;