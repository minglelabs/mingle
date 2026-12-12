import { describe, expect, it } from "vitest";
import {
  isSeoulIdentity,
  isSeoulInternalRequestAuthorized,
  isSeoulRoom,
  issueSeoulTicket,
  readSeoulReaderLanguages,
  readSeoulTranslateSource,
  seoulCorsHeaders,
  seoulGuestSub,
  seoulTranslateReply,
  verifySeoulTicket,
} from "./seoul";

const SECRET = "test-seoul-secret";

describe("seoul ticket", () => {
  it("round-trips a ticket and refuses a changed or expired one", () => {
    const { ticket, expiresIn } = issueSeoulTicket({ sub: "user_1234", kind: "member", name: "하늘" }, SECRET, 1000);
    expect(expiresIn).toBe(6 * 60 * 60);
    expect(verifySeoulTicket(ticket, SECRET, 1001)).toEqual({ sub: "user_1234", kind: "member", name: "하늘", exp: 1000 + 6 * 60 * 60 });
    expect(verifySeoulTicket(ticket, "other-secret", 1001)).toBeNull();
    expect(verifySeoulTicket(ticket, SECRET, 1000 + 6 * 60 * 60 + 1)).toBeNull();
    const [body, signature] = ticket.split(".");
    const forged = Buffer.from(JSON.stringify({ sub: "user_1234", kind: "member", name: "관리자", exp: 9_999_999_999 })).toString("base64url");
    expect(verifySeoulTicket(`${forged}.${signature}`, SECRET, 1001)).toBeNull();
    expect(verifySeoulTicket(`${body}.${signature}.extra`, SECRET, 1001)).toBeNull();
  });

  it("gives one browser one guest, and no guest without a device id", () => {
    const a = seoulGuestSub("3f1c2a4e-aaaa-bbbb-cccc-1234567890ab", SECRET);
    expect(a).toMatch(/^guest-[0-9a-f]{24}$/);
    expect(seoulGuestSub("3F1C2A4E-AAAA-BBBB-CCCC-1234567890AB", SECRET)).toBe(a);
    expect(seoulGuestSub("another-device-0001", SECRET)).not.toBe(a);
    expect(seoulGuestSub("3f1c2a4e-aaaa-bbbb-cccc-1234567890ab", "other")).not.toBe(a);
    expect(seoulGuestSub("short", SECRET)).toBeNull();
    expect(seoulGuestSub("has spaces in it 123", SECRET)).toBeNull();
    expect(seoulGuestSub(undefined, SECRET)).toBeNull();
  });
});

describe("seoul internal routes' guards", () => {
  it("accepts only the configured secret", () => {
    const env = { SEOUL_INTERNAL_SECRET: "s3cret" } as unknown as NodeJS.ProcessEnv;
    expect(isSeoulInternalRequestAuthorized("s3cret", env)).toBe(true);
    expect(isSeoulInternalRequestAuthorized("s3cre", env)).toBe(false);
    expect(isSeoulInternalRequestAuthorized(null, env)).toBe(false);
    expect(isSeoulInternalRequestAuthorized("", {} as NodeJS.ProcessEnv)).toBe(false);
  });

  it("names only Hash Seoul talks, never a chat room's call", () => {
    expect(isSeoulRoom("voice-seoul-0-g12")).toBe(true);
    expect(isSeoulRoom("voice-clxyz123")).toBe(false);
    expect(isSeoulRoom("voice-lounge")).toBe(false);
    expect(isSeoulRoom("voice-seoul-")).toBe(false);
    expect(isSeoulRoom("voice-seoul-0/../x")).toBe(false);
    expect(isSeoulIdentity("guest-0123456789abcdef01234567~0.12")).toBe(true);
    expect(isSeoulIdentity("cmabc123~3.4")).toBe(true);
    expect(isSeoulIdentity("cmabc123")).toBe(false);
    expect(isSeoulIdentity("interpreter-voice-seoul-0-g1")).toBe(false);
  });

  it("takes reader languages only for a Hash Seoul talk", () => {
    expect(readSeoulReaderLanguages("voice-seoul-0-g1", ["ko", "ja", "ko", "not a lang", 3])).toEqual(["ko", "ja"]);
    expect(readSeoulReaderLanguages("voice-seoul-0-g1", [])).toEqual([]);
    expect(readSeoulReaderLanguages("voice-seoul-0-g1", undefined)).toBeNull();
    expect(readSeoulReaderLanguages("voice-clxyz123", ["ko"])).toBeNull();
  });
});

describe("seoul chat translation", () => {
  it("finds the language of a message the world server says to find out", () => {
    expect(readSeoulTranslateSource("auto")).toBe("unknown");
    expect(readSeoulTranslateSource(" AUTO ")).toBe("unknown");
    expect(readSeoulTranslateSource("ko")).toBe("ko");
    expect(readSeoulTranslateSource("zh-TW")).toBe("zh-TW");
    expect(readSeoulTranslateSource("automatic")).toBeNull();
    expect(readSeoulTranslateSource(undefined)).toBeNull();
  });

  it("says what language the message turned out to be in, only when asked to find out", () => {
    const payload = { translations: { en: "Hello", ko: "안녕하세요", ja: "" }, sourceLanguage: "ko" };
    expect(seoulTranslateReply(payload, true)).toEqual({ translations: { en: "Hello", ko: "안녕하세요" }, sourceLanguage: "ko" });
    expect(seoulTranslateReply(payload, false)).toEqual({ translations: { en: "Hello", ko: "안녕하세요" } });
    expect(seoulTranslateReply({ translations: { en: "Hello" }, sourceLanguage: "unknown language" }, true)).toEqual({ translations: { en: "Hello" } });
    expect(seoulTranslateReply({}, true)).toEqual({ translations: {} });
  });
});

describe("seoul ticket CORS", () => {
  it("lets only this computer ask when no origin is configured", () => {
    const env = {} as NodeJS.ProcessEnv;
    expect(seoulCorsHeaders("http://localhost:4310", env)["access-control-allow-origin"]).toBe("http://localhost:4310");
    expect(seoulCorsHeaders("http://127.0.0.1:4310", env)["access-control-allow-origin"]).toBe("http://127.0.0.1:4310");
    expect(seoulCorsHeaders("https://evil.example", env)).toEqual({});
    expect(seoulCorsHeaders("https://localhost.evil.example", env)).toEqual({});
    expect(seoulCorsHeaders(null, env)).toEqual({});
  });

  it("lets only the listed origins ask once they are configured", () => {
    const env = { SEOUL_WEB_ORIGINS: "https://seoul.hashchat.app/, https://hashchat.app" } as unknown as NodeJS.ProcessEnv;
    expect(seoulCorsHeaders("https://seoul.hashchat.app", env)).toEqual({
      "access-control-allow-origin": "https://seoul.hashchat.app",
      "access-control-allow-credentials": "true",
      vary: "origin",
    });
    expect(seoulCorsHeaders("http://localhost:4310", env)).toEqual({});
  });
});
