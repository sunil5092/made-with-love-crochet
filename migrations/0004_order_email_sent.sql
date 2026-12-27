-- Order confirmation email idempotency flag.
-- The API also self-creates this column if missing, and tolerates it
-- already existing, so deploy/migration order is safe. If you run this
-- manually after the code already added the column, a "duplicate column"
-- error simply means it is already in place.
ALTER TABLE orders ADD COLUMN email_sent INTEGER NOT NULL DEFAULT 0;
