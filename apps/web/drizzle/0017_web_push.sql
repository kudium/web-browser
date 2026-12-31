CREATE TABLE "push_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"subscription" text NOT NULL,
	"payload" text NOT NULL,
	"topic" text,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"expires" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" text PRIMARY KEY NOT NULL,
	"receiver" text NOT NULL,
	"application_key" text NOT NULL,
	"expires" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "push_messages" ADD CONSTRAINT "push_messages_subscription_push_subscriptions_id_fk" FOREIGN KEY ("subscription") REFERENCES "public"."push_subscriptions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "push_queue" ON "push_messages" USING btree ("subscription","created");--> statement-breakpoint
CREATE INDEX "push_message_expiry" ON "push_messages" USING btree ("expires");--> statement-breakpoint
CREATE INDEX "push_receiver" ON "push_subscriptions" USING btree ("receiver");--> statement-breakpoint
CREATE INDEX "push_expiry" ON "push_subscriptions" USING btree ("expires");