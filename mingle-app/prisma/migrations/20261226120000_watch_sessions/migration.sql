-- Watching YouTube together in a room: one row per room at most. Additive only.

CREATE TABLE "app"."app_watch_sessions" (
    "channel_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "video_id" TEXT,
    "title" TEXT,
    "duration_ms" INTEGER,
    "position_ms" INTEGER NOT NULL DEFAULT 0,
    "playing" BOOLEAN NOT NULL DEFAULT true,
    "started_by_user_id" TEXT NOT NULL,
    "anchor_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_watch_sessions_pkey" PRIMARY KEY ("channel_id")
);

ALTER TABLE "app"."app_watch_sessions" ADD CONSTRAINT "app_watch_sessions_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "app"."app_conversation_channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Closed to the Supabase API roles, like the other tables; the app connects as the owner.
ALTER TABLE "app"."app_watch_sessions" ENABLE ROW LEVEL SECURITY;
