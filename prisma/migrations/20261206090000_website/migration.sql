-- AlterTable
ALTER TABLE "Trip" ADD COLUMN     "cardImage" TEXT,
ADD COLUMN     "cardText" TEXT,
ADD COLUMN     "cardTitle" TEXT,
ADD COLUMN     "content" JSONB,
ADD COLUMN     "days" INTEGER,
ADD COLUMN     "ogImage" TEXT,
ADD COLUMN     "published" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "seoDescription" TEXT,
ADD COLUMN     "seoTitle" TEXT,
ADD COLUMN     "siteOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "slug" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "Departure" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT '₪',
ADD COLUMN     "guideName" TEXT,
ADD COLUMN     "guideNote" TEXT,
ADD COLUMN     "registerUrl" TEXT,
ADD COLUMN     "showOnSite" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "singleSupplement" INTEGER,
ADD COLUMN     "siteStatus" TEXT;

-- CreateTable
CREATE TABLE "SiteTerm" (
    "id" TEXT NOT NULL,
    "taxonomy" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "image" TEXT,
    "description" TEXT,
    "seoTitle" TEXT,
    "seoDescription" TEXT,

    CONSTRAINT "SiteTerm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Testimonial" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "quote" TEXT,
    "content" TEXT,
    "image" TEXT,
    "tripId" TEXT,
    "tripName" TEXT,
    "guide" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "showOnHome" BOOLEAN NOT NULL DEFAULT false,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Testimonial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SitePage" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'PAGE',
    "template" TEXT NOT NULL DEFAULT 'DEFAULT',
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "excerpt" TEXT,
    "image" TEXT,
    "body" TEXT,
    "data" JSONB,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seoTitle" TEXT,
    "seoDescription" TEXT,
    "ogImage" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SitePage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteMedia" (
    "id" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "alt" TEXT,
    "sourceUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteMedia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteRedirect" (
    "id" TEXT NOT NULL,
    "from" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteRedirect_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_SiteTermToTrip" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_SiteTermToTrip_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "SiteTerm_taxonomy_slug_key" ON "SiteTerm"("taxonomy", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "Testimonial_slug_key" ON "Testimonial"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "SitePage_kind_slug_key" ON "SitePage"("kind", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "SiteRedirect_from_key" ON "SiteRedirect"("from");

-- CreateIndex
CREATE INDEX "_SiteTermToTrip_B_index" ON "_SiteTermToTrip"("B");

-- CreateIndex
CREATE UNIQUE INDEX "Trip_slug_key" ON "Trip"("slug");

-- AddForeignKey
ALTER TABLE "Testimonial" ADD CONSTRAINT "Testimonial_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_SiteTermToTrip" ADD CONSTRAINT "_SiteTermToTrip_A_fkey" FOREIGN KEY ("A") REFERENCES "SiteTerm"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_SiteTermToTrip" ADD CONSTRAINT "_SiteTermToTrip_B_fkey" FOREIGN KEY ("B") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateIndex
CREATE UNIQUE INDEX "SiteMedia_sourceUrl_key" ON "SiteMedia"("sourceUrl");
