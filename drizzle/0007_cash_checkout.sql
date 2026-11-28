ALTER TABLE "transactions" ADD COLUMN "idempotency_key" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "request_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_idempotency_key_unique" UNIQUE("user_id","idempotency_key");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_stock_nonnegative_check" CHECK ("products"."stock" >= 0);--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_idempotency_fields_check" CHECK (("transactions"."idempotency_key" is null) = ("transactions"."request_hash" is null));