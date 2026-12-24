/**
 * The microphone is asked for the first time it is used (owner, 2026-12-24),
 * so a refusal is explained there too: until then only a voice message said
 * why nothing was heard. Spoken input went quiet on an iPhone and said
 * "connection failed" on Android; a voice call just showed the mic as off.
 */
type Detail = Record<string, unknown>;

const asDetail = (value: unknown): Detail | null => (typeof value === "object" && value !== null ? value as Detail : null);

/** Spoken input that could not start because the microphone was refused (from the app, iPhone and Android). */
export function isMicrophoneRefusedSttEvent(value: unknown): boolean {
  const detail = asDetail(value);
  if (detail?.type !== "error") return false;
  const message = typeof detail.message === "string" ? detail.message.trim().toLowerCase() : "";
  return detail.code === "mic_permission" || message === "mic_permission_denied" || message === "mic_permission_denied_after_prompt";
}

/** What a voice call last said about its microphone. */
export type CallMicrophone = { available: boolean; on: boolean };

export function readCallMicrophone(value: unknown): CallMicrophone | null {
  const snapshot = asDetail(asDetail(value)?.snapshot);
  if (!snapshot || typeof snapshot.micAvailable !== "boolean") return null;
  return { available: snapshot.micAvailable, on: snapshot.micOn === true };
}

/**
 * Once per try: when the microphone first fails, and when its button is pressed
 * and it fails again. Not for the first word from a call that was already on
 * (the page loaded again): nothing was just tried.
 */
export function isCallMicrophoneRefused(before: CallMicrophone | null, now: CallMicrophone): boolean {
  return before !== null && !now.available && !now.on && (before.available || before.on);
}

/** Says where to allow the microphone, in the app's language. One at a time: the app reports a refusal twice. */
export async function showMicrophoneRefused(): Promise<void> {
  const [{ toast }, { resolveVoiceMessageCopy }] = await Promise.all([import("sonner"), import("@/i18n/voice-message-copy")]);
  toast(resolveVoiceMessageCopy(window.location.pathname.split("/")[1] ?? "").noMicrophone, { id: "microphone-refused" });
}
