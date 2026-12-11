-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "TargetType" AS ENUM ('DOMAIN', 'IP');

-- CreateEnum
CREATE TYPE "RunStatus" AS ENUM ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ModuleType" AS ENUM ('DNS', 'IP', 'WHOIS', 'SSL', 'SUBDOMAINS', 'TECHNOLOGIES');

-- CreateEnum
CREATE TYPE "ModuleStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCESS', 'ERROR', 'CANCELLED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "AssetType" AS ENUM ('DOMAIN', 'SUBDOMAIN', 'IP', 'HOSTNAME', 'NETWORK', 'NAMESERVER', 'MAIL', 'TECHNOLOGY', 'CERTIFICATE', 'REGISTRAR');

-- CreateTable
CREATE TABLE "Investigation" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "target" VARCHAR(253) NOT NULL,
    "targetType" "TargetType" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Investigation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvestigationRun" (
    "id" UUID NOT NULL,
    "investigationId" UUID NOT NULL,
    "status" "RunStatus" NOT NULL DEFAULT 'QUEUED',
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "InvestigationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModuleResult" (
    "id" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "module" "ModuleType" NOT NULL,
    "status" "ModuleStatus" NOT NULL DEFAULT 'PENDING',
    "data" JSONB,
    "error" TEXT,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "ModuleResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationRun" (
    "id" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "status" "RunStatus" NOT NULL DEFAULT 'RUNNING',
    "total" INTEGER NOT NULL,
    "truncatedFrom" INTEGER,
    "active" INTEGER NOT NULL DEFAULT 0,
    "unreachable" INTEGER NOT NULL DEFAULT 0,
    "unknown" INTEGER NOT NULL DEFAULT 0,
    "results" JSONB NOT NULL DEFAULT '[]',
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "VerificationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Asset" (
    "id" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "type" "AssetType" NOT NULL,
    "value" VARCHAR(512) NOT NULL,
    "label" VARCHAR(512) NOT NULL,
    "details" JSONB NOT NULL DEFAULT '[]',
    "status" VARCHAR(32),
    "isRoot" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Relationship" (
    "id" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "sourceId" UUID NOT NULL,
    "targetId" UUID NOT NULL,
    "label" VARCHAR(64) NOT NULL,

    CONSTRAINT "Relationship_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MapLayout" (
    "id" UUID NOT NULL,
    "investigationId" UUID NOT NULL,
    "positions" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MapLayout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Investigation_target_idx" ON "Investigation"("target");

-- CreateIndex
CREATE INDEX "Investigation_updatedAt_idx" ON "Investigation"("updatedAt");

-- CreateIndex
CREATE INDEX "InvestigationRun_investigationId_createdAt_idx" ON "InvestigationRun"("investigationId", "createdAt");

-- CreateIndex
CREATE INDEX "InvestigationRun_status_idx" ON "InvestigationRun"("status");

-- CreateIndex
CREATE INDEX "InvestigationRun_createdAt_idx" ON "InvestigationRun"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ModuleResult_runId_module_key" ON "ModuleResult"("runId", "module");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationRun_runId_key" ON "VerificationRun"("runId");

-- CreateIndex
CREATE INDEX "Asset_type_value_idx" ON "Asset"("type", "value");

-- CreateIndex
CREATE UNIQUE INDEX "Asset_runId_type_value_key" ON "Asset"("runId", "type", "value");

-- CreateIndex
CREATE UNIQUE INDEX "Relationship_runId_sourceId_targetId_label_key" ON "Relationship"("runId", "sourceId", "targetId", "label");

-- CreateIndex
CREATE UNIQUE INDEX "MapLayout_investigationId_key" ON "MapLayout"("investigationId");

-- AddForeignKey
ALTER TABLE "InvestigationRun" ADD CONSTRAINT "InvestigationRun_investigationId_fkey" FOREIGN KEY ("investigationId") REFERENCES "Investigation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModuleResult" ADD CONSTRAINT "ModuleResult_runId_fkey" FOREIGN KEY ("runId") REFERENCES "InvestigationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationRun" ADD CONSTRAINT "VerificationRun_runId_fkey" FOREIGN KEY ("runId") REFERENCES "InvestigationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_runId_fkey" FOREIGN KEY ("runId") REFERENCES "InvestigationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Relationship" ADD CONSTRAINT "Relationship_runId_fkey" FOREIGN KEY ("runId") REFERENCES "InvestigationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Relationship" ADD CONSTRAINT "Relationship_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Relationship" ADD CONSTRAINT "Relationship_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MapLayout" ADD CONSTRAINT "MapLayout_investigationId_fkey" FOREIGN KEY ("investigationId") REFERENCES "Investigation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
