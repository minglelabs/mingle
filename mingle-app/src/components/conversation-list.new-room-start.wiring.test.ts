import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Owner, 2026-12-30: a new room that starts listening by itself confuses the
// people who type. Only those whose rooms open in voice mode get it.
const source = readFileSync(new URL("./conversation-list.tsx", import.meta.url), "utf8");
const start = source.indexOf("const handleCreateConversation = useCallback(");
const create = source.slice(start, source.indexOf("const ensureConversationRoomForQa", start));

describe("a new room starting to listen by itself", () => {
  it("is for voice mode only", () => {
    expect(create).toContain('let shouldAutoStartNewConversation = readDeviceInputMode({');
    expect(create).toContain('}) === "voice";');
    expect(create).toContain("setAutoStartConversationId(shouldAutoStartNewConversation ? nextConversation.id : null);");
  });

  it("does not ask for the microphone in keyboard mode", () => {
    const decided = create.indexOf("readDeviceInputMode(");
    const asked = create.indexOf("getUserMedia({ audio: true })");
    expect(decided).toBeGreaterThan(0);
    expect(asked).toBeGreaterThan(decided);
    expect(create.slice(decided, asked)).toContain("&& shouldAutoStartNewConversation && navigator.mediaDevices?.getUserMedia");
  });
});
