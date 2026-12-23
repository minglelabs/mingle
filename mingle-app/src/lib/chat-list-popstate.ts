/**
 * Going back and forward inside the chat list page never asks the server.
 *
 * The list and its rooms are one page: opening a room only adds a history
 * entry, and the page draws either from what it already has. The router does
 * not know that. It keeps a stored route on every entry, and on a back it
 * restores that route. After a page load, or when the entry had been another
 * screen's (see direct-conversation-navigation.ts), the stored route does not
 * match the entry's address: the router asked the server twice and then loaded
 * the whole document again. The picture froze in the middle of the swipe until
 * the new document came, and the same for a keyboard that was closing (owner's
 * iPhone, 2026-12-24: 8.6 s).
 *
 * So the stored route is taken off the entry before the router reads it. The
 * router then keeps the page that is on screen and only follows the address
 * (next/dist/client/components/router-reducer/reducers/restore-reducer.js).
 *
 * An inline script in the root layout: popstate listeners on `window` run in
 * the order they were added, and the router adds its own when it hydrates.
 */
export const CHAT_LIST_PAGE_PATH_KEY = "__MINGLE_CHAT_LIST_PAGE_PATH__";

export const CHAT_LIST_POPSTATE_SCRIPT = `(function(){
window.addEventListener("popstate",function(event){try{
var path=window[${JSON.stringify(CHAT_LIST_PAGE_PATH_KEY)}];
if(!path||window.location.pathname!==path)return;
var state=event.state;if(!state||typeof state!=="object")return;
state.__NA=true;delete state.__PRIVATE_NEXTJS_INTERNALS_TREE;
}catch(e){}},true);
})();`;

/** The chat list tells its path while it is on screen, and null when it goes away. */
export function setChatListPagePath(path: string | null): void {
  if (typeof window === "undefined") return;
  (window as unknown as Record<string, unknown>)[CHAT_LIST_PAGE_PATH_KEY] = path;
}
