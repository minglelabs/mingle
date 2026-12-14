import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const bio = read("src/components/profile-bio.tsx");

describe("a self-introduction above buttons (QA 12-12: Follow / Message moved under a finger)", () => {
  it("keeps the flags row's place from the first frame until the first read answers", () => {
    expect(bio).toContain("const holdingFlagsRow = holdFlagsRow && Boolean(viewerId) && !showChips && (!snapshot || snapshot.detecting)");
    expect(bio).toContain('{holdingFlagsRow ? <div className="mt-1 h-11" data-qa="profile-bio-flags-hold" aria-hidden="true" /> : null}');
    // The same box as the real row: its own margin, and the chips' height.
    expect(bio).toContain('{showChips && <div className="mt-1" data-qa="profile-bio-language-chips">');
    expect(read("src/components/feed/post-language-chips.tsx")).toContain("h-11");
  });

  it("does not let a shorter translation that arrives by itself pull the page up", () => {
    expect(bio).toContain("held.height = Math.max(held.height, element.offsetHeight)");
    expect(bio).toContain("element.style.minHeight = `${held.height}px`");
    // Another bio, or the same person's edited one, starts again from nothing.
    expect(bio).toContain("if (heldText.current.bio !== bio) heldText.current = { bio, height: 0, released: false }");
  });

  it("lets the text go as soon as the reader picks a flag", () => {
    const onSelect = bio.slice(bio.indexOf("onSelect={(chip) => {"));
    expect(onSelect.indexOf("heldText.current.released = true")).toBeGreaterThan(-1);
    expect(onSelect.indexOf("heldText.current.released = true")).toBeLessThan(onSelect.indexOf("setShowOriginal(true)"));
  });

  it("is asked for by both profile headers, whose buttons sit right below", () => {
    expect(read("src/components/public-user-profile-screen.tsx")).toContain("<ProfileBio userId={profile.id} initialBio={bio} locale={locale} holdFlagsRow />");
    expect(read("src/components/my-page.tsx")).toContain("<ProfileBio userId={sessionUserId} initialBio={bio} locale={locale} holdFlagsRow />");
  });
});
