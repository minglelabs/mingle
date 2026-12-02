-- Voice goes from 10 Hash per minute (8 in the promo until 2026-12-12) to 3 Hash
-- per minute (margin 1.5 included). Measured Soniox cost from its usage-logs API,
-- 2026-11-11..12-02, stt-rt-v6, 152 h: 500 input audio tokens + ~171 output text
-- tokens per minute = $0.102/h = ~1.7 Hash/min at cost. 3 Hash/min covers that
-- plus the ~30% store fee. Translation of spoken turns is still included.
-- 3 Hash/min = $0.0333333 base per minute.
UPDATE "app"."app_coin_pricing_rates"
SET "effective_to" = '2026-12-02 07:00:00'
WHERE "kind" = 'stt' AND "model" = '*' AND "unit" = 'second'
  AND ("effective_to" IS NULL OR "effective_to" > '2026-12-02 07:00:00');

INSERT INTO "app"."app_coin_pricing_rates" ("id", "kind", "provider", "model", "unit", "usd_micro_per_million_units", "margin_bps", "created_by_admin", "note", "effective_from") VALUES
  ('rate_voice_flat_second_3', 'stt', '*', '*', 'second', 33333333, 15000, 'seed', 'Flat voice price: 3 Hash/min with margin, covers Soniox (~1.7 Hash/min measured) and translation of spoken turns', '2026-12-02 07:00:00')
ON CONFLICT ("id") DO NOTHING;
