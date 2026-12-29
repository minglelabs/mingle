import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getProfileImage } = vi.hoisted(() => ({ getProfileImage: vi.fn() }));
vi.mock("@/server/profile-image-storage", () => ({ getProfileImage }));

import { GET } from "./route";

const googleFetch = vi.fn<typeof fetch>();
const get = (source: string, path: string) =>
  GET(new Request("https://app.example/"), { params: Promise.resolve({ source, path: path.split("/") }) });

describe("GET /api/profile-photos/<source>/<path>", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal("fetch", googleFetch);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("hands out a stored photo, kept on the device for good", async () => {
    getProfileImage.mockResolvedValue({ body: new Uint8Array([1, 2, 3]), contentType: "image/jpeg" });
    const response = await get("stored", "profiles/user-1/photo-1.jpg");
    expect(getProfileImage).toHaveBeenCalledWith("profiles/user-1/photo-1.jpg");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("hands out a Google account's photo, kept for a day", async () => {
    googleFetch.mockResolvedValue(new Response(new Uint8Array([4]), { headers: { "content-type": "image/png" } }));
    const response = await get("google", "a/AbC_1-2=s96-c");
    expect(googleFetch).toHaveBeenCalledWith("https://lh3.googleusercontent.com/a/AbC_1-2=s96-c", expect.objectContaining({ redirect: "error" }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, max-age=86400");
  });

  it("answers nothing but profile photos", async () => {
    for (const [source, path] of [["stored", "post-images/user-1/photo.jpg"], ["stored", "profiles/user-1/../../x.jpg"], ["google", "a/AbC"], ["elsewhere", "profiles/user-1/photo-1.jpg"]]) {
      expect((await get(source, path)).status).toBe(404);
    }
    expect(getProfileImage).not.toHaveBeenCalled();
    expect(googleFetch).not.toHaveBeenCalled();
  });

  it("says a photo is gone, or that it cannot be read now, without either being remembered", async () => {
    getProfileImage.mockResolvedValueOnce(null);
    const gone = await get("stored", "profiles/user-1/photo-1.jpg");
    expect([gone.status, gone.headers.get("cache-control")]).toEqual([404, "no-store"]);
    getProfileImage.mockRejectedValueOnce(new Error("storage"));
    const unreadable = await get("stored", "profiles/user-1/photo-1.jpg");
    expect([unreadable.status, unreadable.headers.get("cache-control")]).toEqual([503, "no-store"]);

    googleFetch.mockResolvedValueOnce(new Response("", { status: 404 }));
    expect((await get("google", "a/AbC=s96-c")).status).toBe(404);
    googleFetch.mockResolvedValueOnce(new Response("", { status: 500 }));
    expect((await get("google", "a/AbC=s96-c")).status).toBe(503);
    googleFetch.mockResolvedValueOnce(new Response("<html>", { headers: { "content-type": "text/html" } }));
    expect((await get("google", "a/AbC=s96-c")).status).toBe(404);
  });
});
