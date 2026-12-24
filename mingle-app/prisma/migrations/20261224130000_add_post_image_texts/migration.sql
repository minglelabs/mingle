-- Photo text translation for posts: the text read from one post photo plus one
-- translation row per (photo, language). Additive only: two new tables.

CREATE TABLE "app"."app_post_image_texts" (
    "image_object_key" TEXT NOT NULL,
    "post_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "attempt_id" TEXT,
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "deadline_at" TIMESTAMP(3) NOT NULL,
    "source_language" TEXT,
    "blocks" JSONB,
    "provider" TEXT,
    "model" TEXT,
    "prompt_tokens" INTEGER,
    "completion_tokens" INTEGER,
    "error_code" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_post_image_texts_pkey" PRIMARY KEY ("image_object_key")
);

CREATE TABLE "app"."app_post_image_text_translations" (
    "image_object_key" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "attempt_id" TEXT NOT NULL,
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "deadline_at" TIMESTAMP(3) NOT NULL,
    "texts" JSONB,
    "derived_from" TEXT,
    "provider" TEXT,
    "model" TEXT,
    "prompt_tokens" INTEGER,
    "completion_tokens" INTEGER,
    "error_code" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_post_image_text_translations_pkey" PRIMARY KEY ("image_object_key","language")
);

CREATE INDEX "app_post_image_texts_post_idx" ON "app"."app_post_image_texts"("post_id");

ALTER TABLE "app"."app_post_image_texts" ADD CONSTRAINT "app_post_image_texts_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "app"."app_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "app"."app_post_image_text_translations" ADD CONSTRAINT "app_post_image_text_translations_image_object_key_fkey" FOREIGN KEY ("image_object_key") REFERENCES "app"."app_post_image_texts"("image_object_key") ON DELETE CASCADE ON UPDATE CASCADE;

-- Closed to the Supabase API roles, like the other tables; the app connects as the owner.
ALTER TABLE "app"."app_post_image_texts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "app"."app_post_image_text_translations" ENABLE ROW LEVEL SECURITY;
