import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ProfileImagePreview from "./profile-image-preview";

describe("ProfileImagePreview", () => {
  it("shows identity details together with the primary language", () => {
    const html = renderToStaticMarkup(
      createElement(ProfileImagePreview, {
        open: true,
        image: null,
        alt: "Mina",
        name: "Mina Song",
        handle: "mina.song",
        bio: "Seamless conversations.",
        language: "ko",
        languageLabel: "Primary language",
        languageName: "Korean",
        closeLabel: "Close",
        onClose: () => {},
      }),
    );

    expect(html).toContain("Mina Song");
    expect(html).toContain("@mina.song");
    expect(html).toContain("Seamless conversations.");
    expect(html).toContain("Primary language");
    expect(html).toContain("Korean");
    // The photo has the top 60%, never a circle.
    expect(html).toContain("h-[60%]");
    expect(html).not.toContain("rounded-full border");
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
