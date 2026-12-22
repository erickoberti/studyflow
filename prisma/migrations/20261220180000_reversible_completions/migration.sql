ALTER TABLE "CycleProgramCompletion"
  ALTER COLUMN "sourceSessionId" DROP NOT NULL,
  ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'CYCLE',
  ADD CONSTRAINT "CycleProgramCompletion_origin_check" CHECK (
    ("kind" = 'MANUAL' AND "sourceSessionId" IS NULL)
    OR ("kind" IN ('CYCLE', 'LINKED') AND "sourceSessionId" IS NOT NULL)
  );
