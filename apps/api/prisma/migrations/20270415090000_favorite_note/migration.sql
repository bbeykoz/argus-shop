-- İlan notu (ADR-0146): favorinin kişiye özel notu
ALTER TABLE "Favorite" ADD COLUMN "note" VARCHAR(500);
