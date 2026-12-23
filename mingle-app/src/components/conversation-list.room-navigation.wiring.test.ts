import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(join(__dirname, "conversation-list.tsx"), "utf8");

function between(start: string, end: string): string {
  const from = source.indexOf(start);
  expect(from, start).toBeGreaterThanOrEqual(0);
  return source.slice(from, source.indexOf(end, from));
}

// Owner's iPhone, 2026-12-24: a tapped notification left the room that was open
// on screen, a swipe back showed that room again, and the list ignored taps.
describe("a room asked for from outside the chat list", () => {
  it("is opened by the list itself while the list is on screen and past the first questions", () => {
    expect(source).toContain(
      'if (languageOnboardingPhase !== "ready") return;\n    setChatListRoomOpener(openRoomInPlace);\n    return () => setChatListRoomOpener(null);',
    );
  });

  // The address says a room, the list is on screen, and nothing opens.
  it("opens also when the router changed the address after the list was drawn", () => {
    const sync = between("function RouterLocationSearchSync()", "function useConversationIdFromSearch()");
    expect(sync).toContain("const searchParams = useSearchParams();");
    expect(sync).toContain("notifyLocationSearchSync();\n  }, [searchParams]);");
    expect(source).toContain("<RouterLocationSearchSync />");
  });

  it("closes the room that is open: it goes the way of a message from a profile", () => {
    const opener = between("const openRoomInPlace = ", "setChatListRoomOpener(openRoomInPlace)");
    expect(opener).toContain("await startDirectConversationFromProfile(target, { whileSettling: true });");
    // A room the list does not have yet (a first message) is looked up first.
    expect(opener).toContain("?? await hydrateConversationSummary(conversationId);");
    // The last request wins, also over one still being looked up.
    expect(opener).toContain("if (roomOpenRequestRef.current !== request || isCreatingConversationRef.current) return;");
  });

  it("closes a profile or a shared chat that a link opened over the list first", () => {
    const opener = between("const openRoomInPlace = ", "setChatListRoomOpener(openRoomInPlace)");
    const consumed = opener.indexOf("hasNativeProfileHistoryEntry() || hasNativeConversationShareHistoryEntry()");
    expect(consumed).toBeGreaterThan(opener.indexOf("await consumeCurrentHistoryEntry("));
    expect(consumed).toBeLessThan(opener.indexOf("await startDirectConversationFromProfile("));
  });

  it("is left to the route while signing in or making a room", () => {
    const opener = between("const openRoomInPlace = ", "const request = ");
    for (const guard of [
      'sessionStatusRef.current !== "authenticated"',
      "isCreatingConversationRef.current",
      "isImportingLegacyConversationRef.current",
    ]) expect(opener).toContain(guard);
    expect(opener).toContain(") return false;");
  });

  it("gives way to a room tapped in the list afterwards", () => {
    expect(between("const handleOpenConversation = ", "openConversationSummary(matchedConversation)"))
      .toContain("roomOpenRequestRef.current += 1;");
  });
});

describe("the entry under an open room", () => {
  it("is the list, with no mark of another room", () => {
    const settle = between("function settleListHistoryEntryUnderRoom()", "function buildConversationApiPath");
    expect(settle).toContain("buildConversationHistoryState(null, window.history.state)");
    expect(between('if (syncHistory === "push") {\n          settle', "nextUrl,"))
      .toContain("window.history.pushState(");
  });
});

describe("leaving a room with no page behind it", () => {
  const close = between("const handleCloseActiveConversation = ", "}, [activeConversation, closeConversationOverlay");

  it("steps back only when there is an entry to step back to", () => {
    expect(close).toContain("&& canPageStepBack(window)");
    expect(close).not.toContain("window.history.length > 1");
  });

  it("does not wait for good for a back that nobody answers", () => {
    expect(close).toContain('replaceConversationOverlayUrl(null, "history-back-unanswered");');
    expect(close.indexOf("window.history.back();")).toBeLessThan(close.indexOf("HISTORY_BACK_ANSWER_MS"));
  });
});
