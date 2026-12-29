-- Chat texts handed to the Claude CLI on the staff Mac (owner, 2026-12-29).
-- A row lives only while its answer is awaited. Additive only.
CREATE TABLE IF NOT EXISTS "app"."app_llm_cli_jobs" (
  "id" TEXT NOT NULL,
  "instructions" TEXT NOT NULL,
  "input" TEXT NOT NULL,
  "schema" TEXT NOT NULL,
  "effort" TEXT NOT NULL DEFAULT 'low',
  "state" TEXT NOT NULL DEFAULT 'waiting',
  "answer" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "app_llm_cli_jobs_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "app"."app_llm_cli_jobs" ENABLE ROW LEVEL SECURITY;
