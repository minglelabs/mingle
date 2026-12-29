import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildGoogleMapsEmbedUrl,
  normalizeProfileLocation,
  peekLocalizedProfileLocation,
  profileLocationLabel,
  reverseGeocodeProfileLocation,
} from "@/lib/profile-location";

const originalGoogleMapsEmbedApiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY;

afterEach(() => {
  if (originalGoogleMapsEmbedApiKey === undefined) delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY;
  else process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY = originalGoogleMapsEmbedApiKey;
});

describe("profile location helpers", () => {
  it("accepts valid coordinates and normalizes location labels", () => {
    expect(normalizeProfileLocation({
      latitude: 37.57,
      longitude: 126.98,
      city: " 서울 ",
      country: "대한민국",
      countryCode: "KR",
    })).toEqual({
      latitude: 37.57,
      longitude: 126.98,
      city: "서울",
      country: "대한민국",
      countryCode: "kr",
    });
  });

  it("rejects invalid coordinates", () => {
    expect(normalizeProfileLocation({ latitude: 91, longitude: 0 })).toBeNull();
    expect(normalizeProfileLocation({ latitude: 0, longitude: Number.NaN })).toBeNull();
  });

  it("names a place, or nothing when neither its city nor its country is known", () => {
    expect(profileLocationLabel({ city: "서울", country: "대한민국" })).toBe("서울, 대한민국");
    expect(profileLocationLabel({ city: null, country: "대한민국" })).toBe("대한민국");
    expect(profileLocationLabel({ city: null, country: null })).toBe("");
    expect(profileLocationLabel(null)).toBe("");
  });

  // The enlarged profile photo shows at once the name the profile under it looked up.
  it("remembers a place's name for each reader's language", async () => {
    const place = { latitude: 35.68, longitude: 139.69, city: "Tokyo", country: "Japan", countryCode: "jp" };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ address: { city: "도쿄", country: "일본", country_code: "jp" } })));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      expect(peekLocalizedProfileLocation(place, "ko")).toBeNull();
      await reverseGeocodeProfileLocation(place, "ko");
      expect(peekLocalizedProfileLocation(place, "ko")).toEqual({ city: "도쿄", country: "일본", countryCode: "jp" });
      expect(peekLocalizedProfileLocation(place, "de")).toBeNull();
      await reverseGeocodeProfileLocation(place, "ko");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it("builds a localized Google Maps Embed URL", () => {
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY = "test-google-maps-key";
    const url = buildGoogleMapsEmbedUrl({
      latitude: 37.57,
      longitude: 126.98,
      city: "서울",
      country: "대한민국",
      countryCode: "kr",
    }, "ko");

    expect(url).toContain("google.com/maps/embed/v1/place");
    expect(url).toContain("language=ko");
    expect(url).toContain("q=37.57%2C126.98");
    expect(url).toContain("key=test-google-maps-key");
  });

  it("does not build a provider URL when the Google Maps key is missing", () => {
    delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY;
    const url = buildGoogleMapsEmbedUrl({
      latitude: 37.57,
      longitude: 126.98,
      city: "서울",
      country: "대한민국",
      countryCode: "kr",
    }, "en");

    expect(url).toBeNull();
  });
});
