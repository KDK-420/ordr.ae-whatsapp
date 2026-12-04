-- When a place came off the waiting list. A place given inside the cancellation cut-off can still
-- be cancelled without losing the session. Additive: existing rows keep NULL.
ALTER TABLE "ClassBooking" ADD COLUMN "promotedAt" TIMESTAMP(3);
