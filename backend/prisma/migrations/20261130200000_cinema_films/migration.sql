-- Cinéma : films et séances (une séance = un événement lié au film).
CREATE TABLE "Film" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "synopsis" TEXT,
    "posterUrl" TEXT,
    "trailerUrl" TEXT,
    "durationMin" INTEGER,
    "ageRating" INTEGER,
    "genre" TEXT,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Film_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Film_slug_key" ON "Film"("slug");
CREATE INDEX "Film_tenantId_idx" ON "Film"("tenantId");

ALTER TABLE "Film" ADD CONSTRAINT "Film_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Event" ADD COLUMN "filmId" TEXT;
CREATE INDEX "Event_filmId_date_idx" ON "Event"("filmId", "date");
ALTER TABLE "Event" ADD CONSTRAINT "Event_filmId_fkey" FOREIGN KEY ("filmId") REFERENCES "Film"("id") ON DELETE SET NULL ON UPDATE CASCADE;
