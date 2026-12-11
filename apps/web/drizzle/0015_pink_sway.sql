CREATE TABLE "relay_audit" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "relay_audit_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"device_id" text NOT NULL,
	"token_id" text NOT NULL,
	"at" bigint NOT NULL,
	"method" text,
	"status" integer NOT NULL,
	"duration_ms" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "relay_clients" (
	"client_id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"redirect_uris" jsonb NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "relay_codes" (
	"code_hash" text PRIMARY KEY NOT NULL,
	"device_id" text NOT NULL,
	"client_id" text NOT NULL,
	"redirect_uri" text NOT NULL,
	"challenge" text NOT NULL,
	"scope" text NOT NULL,
	"name" text NOT NULL,
	"ceiling" text NOT NULL,
	"expires_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "relay_devices" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"enabled" boolean NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "relay_devices_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "relay_tokens" (
	"id" text PRIMARY KEY NOT NULL,
	"hash" text NOT NULL,
	"device_id" text NOT NULL,
	"client_id" text NOT NULL,
	"name" text NOT NULL,
	"ceiling" text NOT NULL,
	"scope" text NOT NULL,
	"created_at" bigint NOT NULL,
	"expires_at" bigint NOT NULL,
	"last_used_at" bigint,
	"revoked_at" bigint,
	CONSTRAINT "relay_tokens_hash_unique" UNIQUE("hash")
);
--> statement-breakpoint
ALTER TABLE "relay_audit" ADD CONSTRAINT "relay_audit_device_id_relay_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."relay_devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relay_codes" ADD CONSTRAINT "relay_codes_device_id_relay_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."relay_devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relay_tokens" ADD CONSTRAINT "relay_tokens_device_id_relay_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."relay_devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "relay_audit_device_idx" ON "relay_audit" USING btree ("device_id","id");--> statement-breakpoint
CREATE INDEX "relay_codes_expiry_idx" ON "relay_codes" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "relay_devices_account_idx" ON "relay_devices" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "relay_tokens_device_idx" ON "relay_tokens" USING btree ("device_id");