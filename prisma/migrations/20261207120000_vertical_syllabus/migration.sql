-- CreateTable
CREATE TABLE "VerticalSyllabus" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "studyGuideId" TEXT,
    "contest" TEXT NOT NULL,
    "agency" TEXT NOT NULL,
    "board" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "examDate" DATE,
    "revision" TEXT NOT NULL,
    "sourceText" TEXT NOT NULL,
    "sourceName" TEXT,
    "sourceType" TEXT,
    "sourceFile" BYTEA,
    "warnings" TEXT[],
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VerticalSyllabus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerticalSyllabusItem" (
    "id" TEXT NOT NULL,
    "syllabusId" TEXT NOT NULL,
    "discipline" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "subtopic" TEXT NOT NULL,
    "original" TEXT NOT NULL,
    "originalOrder" INTEGER NOT NULL,
    "manualOrder" INTEGER NOT NULL,
    "page" INTEGER,
    "section" TEXT NOT NULL,
    "weight" DOUBLE PRECISION,
    "questions" INTEGER,
    "notes" TEXT NOT NULL,
    "reviewed" BOOLEAN NOT NULL,
    "reviewMarked" BOOLEAN NOT NULL,
    "priority" INTEGER,
    "proposalKind" TEXT NOT NULL,
    "proposal" TEXT NOT NULL,
    "coverage" TEXT,
    "manualLinks" JSONB,

    CONSTRAINT "VerticalSyllabusItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VerticalSyllabus_userId_updatedAt_idx" ON "VerticalSyllabus"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "VerticalSyllabus_studyGuideId_idx" ON "VerticalSyllabus"("studyGuideId");

-- CreateIndex
CREATE INDEX "VerticalSyllabusItem_syllabusId_originalOrder_idx" ON "VerticalSyllabusItem"("syllabusId", "originalOrder");

-- AddForeignKey
ALTER TABLE "VerticalSyllabus" ADD CONSTRAINT "VerticalSyllabus_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerticalSyllabus" ADD CONSTRAINT "VerticalSyllabus_studyGuideId_fkey" FOREIGN KEY ("studyGuideId") REFERENCES "StudyGuide"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerticalSyllabusItem" ADD CONSTRAINT "VerticalSyllabusItem_syllabusId_fkey" FOREIGN KEY ("syllabusId") REFERENCES "VerticalSyllabus"("id") ON DELETE CASCADE ON UPDATE CASCADE;
