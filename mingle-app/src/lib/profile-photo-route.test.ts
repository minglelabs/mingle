import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildProfilePhotoRouteScript,
  isProfilePhotoCutOff,
  isProfilePhotoPath,
  reachablePhotoUrl,
  storedPhotoBase,
} from "./profile-photo-route";
import { buildNativeShareTargetDonation } from "./native-share-inbox";

const BUCKET = "https://photos.example.dev/";
const STORED = `${BUCKET}profiles/user-1/photo-1.jpg`;
const STORED_OURS = "/api/profile-photos/stored/profiles/user-1/photo-1.jpg";
const GOOGLE = "https://lh3.googleusercontent.com/a/AbC_1-2=s96-c";
const GOOGLE_OURS = "/api/profile-photos/google/a/AbC_1-2=s96-c";
const DAY = 24 * 60 * 60_000;

type Listener = (event: Record<string, unknown>) => void;

/** The page the script runs in: enough of `<img>` to follow where a picture is loaded from. */
function openPage(country: string | null, options: { storage?: Map<string, string> | null; now?: number } = {}) {
  const storage = options.storage === undefined ? new Map<string, string>() : options.storage;
  const windowListeners: Record<string, Listener[]> = {};
  const documentListeners: Record<string, Listener[]> = {};
  const observers: Array<(changes: unknown[]) => void> = [];
  class FakeElement {
    tagName = "DIV";
    attributes = new Map<string, string>();
    getAttribute(name: string) { return this.attributes.get(name) ?? null; }
    setAttribute(name: string, value: string) { this.attributes.set(name, String(value)); }
  }
  class FakeImage extends FakeElement {
    tagName = "IMG";
    get src() { return this.getAttribute("src") ?? ""; }
    set src(url: string) { FakeElement.prototype.setAttribute.call(this, "src", url); }
  }
  const on = (into: Record<string, Listener[]>) => (type: string, listener: Listener) => { (into[type] ??= []).push(listener); };
  const page: Record<string, unknown> = { addEventListener: on(windowListeners) };
  const blocked = () => { throw new Error("blocked"); };
  runInNewContext(buildProfilePhotoRouteScript({ country, storedBase: BUCKET }), {
    window: page,
    document: { addEventListener: on(documentListeners) },
    localStorage: storage
      ? { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) }
      : { getItem: blocked, setItem: blocked },
    HTMLImageElement: FakeImage,
    Element: FakeElement,
    MutationObserver: class { constructor(run: (changes: unknown[]) => void) { observers.push(run); } observe() {} disconnect() {} },
    Date: { now: () => options.now ?? 1_800_000_000_000 },
  });
  const route = page.__MINGLE_PHOTO_ROUTE__ as (url: string) => string;
  const picture = (url: string) => { const image = new FakeImage(); image.setAttribute("src", url); return image; };
  /** Returns whether the screen that draws the picture hears of the failure. */
  const fails = (image: FakeElement) => {
    let heard = true;
    windowListeners.error?.forEach((listener) => listener({ target: image, stopImmediatePropagation: () => { heard = false; } }));
    return heard;
  };
  const loads = (image: FakeElement) => documentListeners.load?.forEach((listener) => listener({ target: image }));
  return { route, picture, fails, loads, storage, observers, FakeElement, FakeImage };
}

/** The photo's own address fails, ours answers. */
function onlyOursLoads(page: ReturnType<typeof openPage>, url = STORED) {
  const image = page.picture(url);
  page.fails(image);
  page.loads(image);
  return image;
}

describe("profile photos where their address is blocked", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it("come from our server from the first one in the countries that block the bucket", () => {
    for (const country of ["ID", "RU", "TR"]) {
      const page = openPage(country);
      expect(page.picture(STORED).getAttribute("src")).toBe(STORED_OURS);
      const probe = new page.FakeImage();
      probe.src = STORED;
      expect(probe.src).toBe(STORED_OURS);
      expect(page.picture(GOOGLE).src).toBe(GOOGLE);
      expect(page.picture("/chat/icon.png").src).toBe("/chat/icon.png");
    }
  });

  it("come from our server in China when they are a Google account's", () => {
    const page = openPage("CN");
    expect(page.picture(GOOGLE).src).toBe(GOOGLE_OURS);
    expect(page.picture(STORED).src).toBe(STORED);
  });

  it("stay where they are for everyone else", () => {
    for (const country of ["KR", "US", null]) {
      const page = openPage(country);
      expect(page.picture(STORED).src).toBe(STORED);
      expect(page.picture(GOOGLE).src).toBe(GOOGLE);
      expect(page.observers).toHaveLength(0);
    }
    expect(isProfilePhotoCutOff("stored", "ID")).toBe(true);
    expect(isProfilePhotoCutOff("stored", null)).toBe(false);
  });

  it("move over when they stand in the server's HTML", () => {
    const page = openPage("ID");
    const written = new page.FakeImage();
    page.FakeElement.prototype.setAttribute.call(written, "src", STORED);
    page.observers[0]([{ addedNodes: [new page.FakeElement(), written] }]);
    expect(written.src).toBe(STORED_OURS);
  });

  it("are asked from us once when they fail elsewhere, before the screen gives up on them", () => {
    const page = openPage("KR");
    const image = page.picture(STORED);
    expect(page.fails(image)).toBe(false);
    expect(image.src).toBe(STORED_OURS);
    // Ours fails too: now the screen draws its placeholder.
    expect(page.fails(image)).toBe(true);
    expect(image.src).toBe(STORED_OURS);
    expect(page.fails(page.picture("/chat/icon.png"))).toBe(true);
    expect(page.fails(new page.FakeElement())).toBe(true);
  });

  it("come straight from us, for a week, after two in a row that only we could load", () => {
    const storage = new Map<string, string>();
    const page = openPage("KR", { storage, now: 1_800_000_000_000 });
    onlyOursLoads(page);
    expect(page.picture(STORED).src).toBe(STORED);
    onlyOursLoads(page);
    expect(page.picture(STORED).src).toBe(STORED_OURS);
    expect(page.picture(GOOGLE).src).toBe(GOOGLE);

    expect(openPage("KR", { storage, now: 1_800_000_000_000 + 6 * DAY }).picture(STORED).src).toBe(STORED_OURS);
    expect(openPage("KR", { storage, now: 1_800_000_000_000 + 8 * DAY }).picture(STORED).src).toBe(STORED);
  });

  it("do not move over for one bad moment, or without a connection", () => {
    const page = openPage("KR");
    onlyOursLoads(page);
    page.loads(page.picture(STORED));
    onlyOursLoads(page);
    expect(page.picture(STORED).src).toBe(STORED);

    const offline = openPage("KR");
    for (let i = 0; i < 5; i += 1) { const image = offline.picture(STORED); offline.fails(image); offline.fails(image); }
    expect(offline.picture(STORED).src).toBe(STORED);
    expect(offline.storage?.size).toBe(0);
  });

  it("work without the device's storage", () => {
    const page = openPage("KR", { storage: null });
    onlyOursLoads(page);
    onlyOursLoads(page);
    expect(page.picture(STORED).src).toBe(STORED_OURS);
  });

  it("reach the share sheet by the same way", () => {
    const room = { conversationId: "room-1", title: "", otherMembers: [{ name: "Mina", image: STORED }], origin: "https://app.example" };
    expect(reachablePhotoUrl(STORED)).toBe(STORED);
    expect(buildNativeShareTargetDonation(room)?.avatarUrl).toBe(STORED);
    vi.stubGlobal("window", { __MINGLE_PHOTO_ROUTE__: openPage("ID").route });
    expect(buildNativeShareTargetDonation(room)?.avatarUrl).toBe(`https://app.example${STORED_OURS}`);
  });

  it("are the only thing our address hands out", () => {
    expect(isProfilePhotoPath("stored", "profiles/user-1/photo-1.webp")).toBe(true);
    expect(isProfilePhotoPath("google", "a/AbC_1-2=s96-c")).toBe(true);
    for (const path of ["", "post-images/user-1/photo.jpg", "profiles/user-1/../../secret.jpg", "profiles/user-1/a/b.jpg", "profiles/user-1/list.json"]) {
      expect(isProfilePhotoPath("stored", path)).toBe(false);
    }
    for (const path of ["", "AbC", "a/AbC", "a/AbC=s9999-c", "a/AbC=s96-c?x=1", "a/../AbC=s96-c"]) {
      expect(isProfilePhotoPath("google", path)).toBe(false);
    }
  });

  it("need the bucket's address; without it only Google's are covered", () => {
    vi.stubEnv("CLOUDFLARE_R2_PUBLIC_URL", "");
    vi.stubEnv("R2_PUBLIC_URL", "");
    expect(storedPhotoBase()).toBeNull();
    expect(buildProfilePhotoRouteScript({ country: "ID" })).not.toContain('"stored"');
    vi.stubEnv("CLOUDFLARE_R2_PUBLIC_URL", " https://photos.example.dev// ");
    expect(storedPhotoBase()).toBe(BUCKET);
    for (const wrong of ["photos.example.dev", "http://photos.example.dev", "https://%"]) {
      vi.stubEnv("CLOUDFLARE_R2_PUBLIC_URL", wrong);
      expect(storedPhotoBase()).toBeNull();
    }
    expect(buildProfilePhotoRouteScript({ country: "ID", storedBase: "https://x/</script>" })).not.toContain("</script");
  });
});
