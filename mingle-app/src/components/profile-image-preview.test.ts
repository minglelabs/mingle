import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ProfileImagePreview from "./profile-image-preview";

const render = (props: Partial<Parameters<typeof ProfileImagePreview>[0]>) => renderToStaticMarkup(createElement(ProfileImagePreview, {
  open: true, image: null, alt: "Mina", closeLabel: "Close", onClose: () => {}, ...props,
}));

/** The text of one fact, tags and flags left out. */
function fact(html: string, name: string): string | null {
  const start = html.indexOf(`data-qa="profile-image-preview-${name}"`);
  if (start < 0) return null;
  return html.slice(html.indexOf(">", start) + 1, html.indexOf("</dd>", start)).replace(/<[^>]*>/g, " ").replace(/[^\p{L}\p{N},()\s-]/gu, "").replace(/\s+/g, " ").trim();
}

describe("ProfileImagePreview", () => {
  it("shows who it is in the lower part, the photo in the upper 60%", () => {
    const html = render({ name: "Mina Song", handle: "mina.song", bio: "Seamless conversations." });
    expect(html).toContain("Mina Song");
    expect(html).toContain("@mina.song");
    expect(html).toContain("Seamless conversations.");
    // The photo has the top 60%, never a circle.
    expect(html).toContain("h-[60%]");
    expect(html).not.toContain("rounded-full border");
  });

  // Owner, 2026-12-29: "나이랑 키, 몇번째 유저인지, 편한언어랑 배우려는 언어 각각 뭔지 (실력 단계도), 위치 뭐로 등록했는지도".
  it("shows age, height, member number, languages with levels and the place", () => {
    const html = render({
      locale: "ko",
      name: "Mina Song",
      gender: "female",
      age: 27,
      heightCm: 165,
      memberNumber: 1234,
      country: "KR",
      primaryLanguages: ["ko", "en"],
      interestLanguages: [{ code: "ja", level: 3 }, { code: "fr", level: 1 }],
      location: { latitude: 37.57, longitude: 126.98, city: "서울", country: "대한민국", countryCode: "kr" },
    });
    expect(html).toContain('aria-label="여성, 27세, 165cm"');
    expect(html).toContain("해시챗 1,234번째 가입자");
    expect(fact(html, "country")).toBe("대한민국");
    expect(html).toContain(">편한 언어<");
    expect(fact(html, "primary-languages")).toBe("한국어 영어");
    expect(html).toContain(">관심 언어<");
    expect(fact(html, "interest-languages")).toBe("일본어 일상 대화 프랑스어 처음이에요");
    // Level 3 and level 1 of 5, as dots.
    const dots = html.slice(html.indexOf('data-qa="profile-image-preview-interest-languages"'));
    expect(dots.match(/bg-amber-500/g)).toHaveLength(4);
    expect(dots.match(/bg-white\/25/g)).toHaveLength(6);
    expect(fact(html, "location")).toBe("서울, 대한민국");
  });

  it("leaves out what the member has not filled in", () => {
    const html = render({
      locale: "ko",
      name: "Mina Song",
      primaryLanguages: ["ko"],
      location: { latitude: 37.57, longitude: 126.98, city: null, country: null, countryCode: null },
    });
    expect(fact(html, "primary-languages")).toBe("한국어");
    expect(["country", "interest-languages", "location"].map((name) => fact(html, name))).toEqual([null, null, null]);
    expect(html).not.toContain("profile-member-number");
    expect(html).not.toContain("data-gender");
    expect(render({ name: "Mina Song" })).not.toContain("profile-image-preview-facts");
  });

  it("gets the same values as the profile under it, on My page and on others' profiles", () => {
    const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
    const preview = (file: string) => {
      const source = read(file);
      const start = source.indexOf("<ProfileImagePreview");
      return source.slice(start, source.indexOf("/>", start));
    };
    for (const file of ["./my-page.tsx", "./public-user-profile-screen.tsx"]) {
      for (const prop of [
        "gender={profile.gender}", "age={profile.age}", "heightCm={profile.heightCm}",
        "memberNumber={profile.memberNumber}", "primaryLanguages={primaryLanguages}",
      ]) expect(preview(file)).toContain(prop);
    }
    // One's own place: only while this phone allows its location, as in the line on the page.
    expect(preview("./my-page.tsx")).toContain("location={visibleLocation}");
    expect(read("./my-page.tsx")).toContain("profileLocation={visibleLocation}");
    expect(preview("./public-user-profile-screen.tsx")).toContain("location={isOwnProfile ? null : profile.location}");
  });

  // Owner, 2026-12-24: a square photo lost its left and right in the tall area.
  it("shows the whole photo, cutting nothing off", () => {
    const html = renderToStaticMarkup(createElement(ProfileImagePreview, {
      open: true, image: "https://example.com/p.jpg", alt: "Mina", name: "Mina", closeLabel: "Close", onClose: () => {},
    }));
    expect(html).toMatch(/<img[^>]*alt="Mina"[^>]*object-contain/);
    expect(html).not.toMatch(/<img[^>]*alt="Mina"[^>]*object-cover/);
  });
});
