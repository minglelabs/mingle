/**
 * How a phone's echo canceller did in one call, as the app sends it when it
 * leaves (rn/src/voice/callAudioWatch.ts). Only for the log: numbers and the
 * names iOS gives to outputs and modes, nothing said or heard.
 */
export function readCallAudioReport(value: unknown): Record<string, number | string> | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const report: Record<string, number | string> = {};
  for (const key of ["checks", "off", "repairs", "repaired"]) {
    const count = raw[key];
    if (typeof count !== "number" || !Number.isFinite(count) || count < 0) return null;
    report[key] = Math.min(100_000, Math.floor(count));
  }
  const unasked = raw.unasked;
  if (typeof unasked === "number" && unasked >= 0 && Number.isFinite(unasked)) report.unasked = Math.min(100_000, Math.floor(unasked));
  for (const key of ["output", "mode", "offWith"]) {
    const name = raw[key];
    if (typeof name === "string" && /^[A-Za-z0-9/_-]{1,80}$/.test(name)) report[key] = name;
  }
  return report;
}
