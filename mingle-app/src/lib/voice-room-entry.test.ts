import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseVoiceRoomEntry, VOICE_ROOM_ENTRY_TTL_MS } from "@/lib/voice-room-entry";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("a voice room is always in a voice talk", () => {
  it("marks only the room the voice-room tab just opened, for a minute", () => {
    const now = 1_000_000;
    const mark = JSON.stringify({ conversationId: "room-1", at: now - 5_000 });
    expect(parseVoiceRoomEntry(mark, "room-1", now)).toBe(true);
    expect(parseVoiceRoomEntry(mark, "room-2", now)).toBe(false);
    expect(parseVoiceRoomEntry(mark, "room-1", now + VOICE_ROOM_ENTRY_TTL_MS)).toBe(false);
    expect(parseVoiceRoomEntry(null, "room-1", now)).toBe(false);
    expect(parseVoiceRoomEntry("{", "room-1", now)).toBe(false);
  });

  it("joins the call as a voice room opens, by any way in and each time it is opened, without asking", () => {
    const tab = read("src/components/voice-rooms/voice-rooms-page.tsx");
    expect(tab).toContain("markVoiceRoomEntry(conversationId);");
    const room = read("src/components/LivePhoneDemo/LivePhoneDemo.tsx");
    // The tab's mark, the lounge, or any room that is a voice room (owner, 2026-12-09).
    expect(room).toContain("if (!fromVoiceTab && !alwaysInVoiceTalk && !isVoiceRoom) return");
    // The room screen stays mounted behind the list: closing it lets the next open join again.
    expect(room).toContain("if (!isVisible) voiceRoomEntryJoinedRef.current = null");
    expect(room).toContain("joinVoiceTalk({ conversationId, title: displayConversationTitle || undefined, lang: voiceTalkLang })\n  }, [alwaysInVoiceTalk, conversationId, displayConversationTitle, headerMode, isVisible, isVoiceRoom, voiceTalkAvailable, voiceTalkLang, voiceTalkState.joined])");
  });

  it("shows the voice talk panel as one flat strip across the top, not a floating card", () => {
    const panel = read("src/components/LivePhoneDemo/VoiceTalkPanel.tsx");
    expect(panel).toContain('pointer-events-none absolute inset-x-0 z-30 ${props.tuckedAway ? \'hidden\' : \'\'}`} style={{ top: props.topOffset }}>\n      <motion.div');
    expect(panel).toContain('className="pointer-events-auto overflow-hidden border-b border-gray-100 bg-white"');
    expect(panel).not.toContain("rounded-2xl border border-gray-100 bg-white/95");
  });
});
