import { describe, expect, it } from "vitest";
import { isCallMicrophoneRefused, isMicrophoneRefusedSttEvent, readCallMicrophone, type CallMicrophone } from "@/lib/microphone-refused";

const call = (micAvailable: boolean, micOn: boolean) => readCallMicrophone({ snapshot: { micAvailable, micOn } });

/** How many times a run of call snapshots says the microphone was refused. */
function notices(...snapshots: (CallMicrophone | null)[]): number {
  let before: CallMicrophone | null = null;
  let count = 0;
  for (const now of snapshots) {
    if (!now) continue;
    if (isCallMicrophoneRefused(before, now)) count += 1;
    before = now;
  }
  return count;
}

describe("a refused microphone is explained where it was used", () => {
  it("spoken input: the app's own code, or the message of an older app", () => {
    expect(isMicrophoneRefusedSttEvent({ type: "error", code: "mic_permission", message: "Microphone permission denied", platform: "android" })).toBe(true);
    expect(isMicrophoneRefusedSttEvent({ type: "error", message: "mic_permission_denied_after_prompt" })).toBe(true);
    expect(isMicrophoneRefusedSttEvent({ type: "error", message: "audio_record_failed" })).toBe(false);
    // The app also says this at start, with nothing tried.
    expect(isMicrophoneRefusedSttEvent({ type: "permission", permission: "denied" })).toBe(false);
    expect(isMicrophoneRefusedSttEvent(null)).toBe(false);
  });

  it("a voice call: once when it is refused, and once more for each new press", () => {
    const refused = [call(true, true), call(true, true), call(false, false), call(false, false)];
    expect(notices(...refused)).toBe(1);
    expect(notices(...refused, call(false, true), call(false, false))).toBe(2);
  });

  it("a voice call: quiet for muting, for allowing it, and for a page that loaded again", () => {
    expect(notices(call(true, true), call(true, false), call(true, true))).toBe(0);
    expect(notices(call(false, false), call(false, true), call(true, true))).toBe(0);
    expect(notices(call(false, false), call(false, false))).toBe(0);
    expect(readCallMicrophone({ snapshot: { status: "connected" } })).toBeNull();
  });
});
