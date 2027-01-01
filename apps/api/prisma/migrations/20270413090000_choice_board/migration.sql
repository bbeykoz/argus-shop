-- Birlikte seçelim ve ilan afişi (ADR-0143)
CREATE TYPE "BoardChoice" AS ENUM ('LOVE', 'MAYBE', 'NO');

CREATE TABLE "ChoiceBoard" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "token" VARCHAR(16) NOT NULL,
    "title" VARCHAR(60),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChoiceBoard_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ChoiceBoardItem" (
    "boardId" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "ChoiceBoardItem_pkey" PRIMARY KEY ("boardId","listingId")
);

CREATE TABLE "ChoiceBoardVoter" (
    "id" UUID NOT NULL,
    "boardId" UUID NOT NULL,
    "name" VARCHAR(30) NOT NULL,
    "secretHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChoiceBoardVoter_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ChoiceBoardVote" (
    "voterId" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "choice" "BoardChoice" NOT NULL,

    CONSTRAINT "ChoiceBoardVote_pkey" PRIMARY KEY ("voterId","listingId")
);

CREATE UNIQUE INDEX "ChoiceBoard_token_key" ON "ChoiceBoard"("token");
CREATE INDEX "ChoiceBoard_userId_createdAt_idx" ON "ChoiceBoard"("userId", "createdAt");
CREATE INDEX "ChoiceBoard_expiresAt_idx" ON "ChoiceBoard"("expiresAt");
CREATE INDEX "ChoiceBoardItem_listingId_idx" ON "ChoiceBoardItem"("listingId");
CREATE INDEX "ChoiceBoardVoter_boardId_idx" ON "ChoiceBoardVoter"("boardId");

ALTER TABLE "ChoiceBoard" ADD CONSTRAINT "ChoiceBoard_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChoiceBoardItem" ADD CONSTRAINT "ChoiceBoardItem_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "ChoiceBoard"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChoiceBoardItem" ADD CONSTRAINT "ChoiceBoardItem_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChoiceBoardVoter" ADD CONSTRAINT "ChoiceBoardVoter_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "ChoiceBoard"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChoiceBoardVote" ADD CONSTRAINT "ChoiceBoardVote_voterId_fkey" FOREIGN KEY ("voterId") REFERENCES "ChoiceBoardVoter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Camdaki afişin karekodundan gelenler
ALTER TABLE "Listing" ADD COLUMN "posterScans" INTEGER NOT NULL DEFAULT 0;
