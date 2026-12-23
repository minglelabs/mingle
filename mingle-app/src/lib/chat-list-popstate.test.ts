import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CHAT_LIST_PAGE_PATH_KEY,
  CHAT_LIST_POPSTATE_SCRIPT,
  setChatListPagePath,
} from "@/lib/chat-list-popstate";

const ROUTER_TREE_KEY = "__PRIVATE_NEXTJS_INTERNALS_TREE";
const nextClient = join(process.cwd(), "node_modules/next/dist/client/components");

type PopState = { state: unknown };

/** The page: the inline script first, then the router's listener, as in the browser. */
function page(options: { path: string; chatList: string | null }) {
  const listeners: Array<(event: PopState) => void> = [];
  const window: Record<string, unknown> = {
    location: { pathname: options.path },
    addEventListener: (type: string, listener: (event: PopState) => void) => {
      if (type === "popstate") listeners.push(listener);
    },
    [CHAT_LIST_PAGE_PATH_KEY]: options.chatList,
  };
  runInNewContext(CHAT_LIST_POPSTATE_SCRIPT, { window });

  const router: { reloads: number; restored: unknown[] } = { reloads: 0, restored: [] };
  listeners.push((event) => {
    const state = event.state as Record<string, unknown> | null;
    if (!state) return;
    if (!state.__NA) {
      router.reloads += 1;
      return;
    }
    router.restored.push(state[ROUTER_TREE_KEY]);
  });
  return { router, back: (state: unknown) => listeners.forEach((listener) => listener({ state })) };
}

describe("back and forward inside the chat list page", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("hides the entry's stored route from the router, so nothing is fetched or loaded", () => {
    const t = page({ path: "/ko/conversations", chatList: "/ko/conversations" });
    t.back({ __NA: true, [ROUTER_TREE_KEY]: { tree: "another screen's" }, mark: "kept" });
    expect(t.router).toEqual({ reloads: 0, restored: [undefined] });
  });

  it("does not let the router reload for an entry the app shell made", () => {
    const t = page({ path: "/ko/conversations", chatList: "/ko/conversations" });
    t.back({ __MINGLE_CONVERSATION_HISTORY_ROUTE__: null });
    expect(t.router).toEqual({ reloads: 0, restored: [undefined] });
  });

  it("leaves every other page to the router", () => {
    const tree = { tree: "feed" };
    const leaving = page({ path: "/ko/feed", chatList: "/ko/conversations" });
    leaving.back({ __NA: true, [ROUTER_TREE_KEY]: tree });
    expect(leaving.router.restored).toEqual([tree]);

    // Coming back to the chats from another tab: the list is not on screen yet.
    const returning = page({ path: "/ko/conversations", chatList: null });
    returning.back({ __NA: true, [ROUTER_TREE_KEY]: tree });
    expect(returning.router.restored).toEqual([tree]);
  });

  it("takes an entry without any state as it is", () => {
    const t = page({ path: "/ko/conversations", chatList: "/ko/conversations" });
    expect(() => t.back(null)).not.toThrow();
    expect(t.router).toEqual({ reloads: 0, restored: [] });
  });

  it("knows the path only while the list is on screen", () => {
    const fakeWindow: Record<string, unknown> = {};
    vi.stubGlobal("window", fakeWindow);
    setChatListPagePath("/ko/conversations");
    expect(fakeWindow[CHAT_LIST_PAGE_PATH_KEY]).toBe("/ko/conversations");
    setChatListPagePath(null);
    expect(fakeWindow[CHAT_LIST_PAGE_PATH_KEY]).toBeNull();
  });
});

// The script leans on how the installed router works. A failure here after an
// update of Next means: check again that a back in the chats loads nothing.
describe("the installed router", () => {
  it("still reads the two fields the script changes, in its popstate listener", () => {
    const source = readFileSync(join(nextClient, "app-router.js"), "utf8");
    const listener = source.slice(source.indexOf("const onPopState = "), source.indexOf("addEventListener('popstate', onPopState)"));
    expect(listener).toContain("if (!event.state.__NA) {");
    expect(listener).toContain(`dispatchTraverseAction)(window.location.href, event.state.${ROUTER_TREE_KEY})`);
  });

  it("still keeps the page on screen when an entry has no stored route", () => {
    const source = readFileSync(join(nextClient, "router-reducer/reducers/restore-reducer.js"), "utf8");
    expect(source).toMatch(
      /if \(historyState\) \{\s*treeToRestore = historyState\.tree;[^}]*\} else \{\s*treeToRestore = state\.tree;/,
    );
    // Reached from the listener: no stored route on the entry means no `historyState` here.
    const dispatch = readFileSync(join(nextClient, "app-router-instance.js"), "utf8");
    const traverse = dispatch.slice(dispatch.indexOf("function dispatchTraverseAction("));
    expect(traverse.slice(0, 400)).toMatch(/type: _routerreducertypes\.ACTION_RESTORE,\s*url: new URL\(href\),\s*historyState/);
  });
});

describe("wiring", () => {
  const read = (path: string) => readFileSync(join(process.cwd(), "src", path), "utf8");

  it("is an inline script of the root layout, so it is there before the router", () => {
    const layout = read("app/layout.tsx");
    expect(layout).toContain("dangerouslySetInnerHTML={{ __html: CHAT_LIST_POPSTATE_SCRIPT }}");
    expect(layout.indexOf("CHAT_LIST_POPSTATE_SCRIPT }}")).toBeLessThan(layout.indexOf("<AuthSessionProvider"));
  });

  it("is on while the chat list is on screen", () => {
    const list = read("components/conversation-list.tsx");
    expect(list).toContain("setChatListPagePath(`/${locale}/conversations`);\n    return () => setChatListPagePath(null);");
  });
});
