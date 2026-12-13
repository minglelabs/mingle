import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const screen = readFileSync(join(process.cwd(), "src/components/selfie-verify-screen.tsx"), "utf8");

describe("the selfie check's promise that nothing leaves the phone (QA 12-12)", () => {
  it("still starts by itself: no Start tap (owner, 2026-11-25)", () => {
    expect(screen).toContain('if (phase !== "intro" || autoStartedRef.current) return;');
    expect(screen).toContain("autoStartedRef.current = true;");
  });

  it("is on screen in every phase, above the camera, not only in the intro nobody gets to read", () => {
    const privacy = screen.indexOf('data-qa="selfie-verify-privacy"');
    const intro = screen.indexOf("{copy.body}");
    expect(privacy).toBeGreaterThan(-1);
    expect(intro).toBeGreaterThan(privacy);
    expect(screen.match(/\{copy\.privacy\}/g)).toHaveLength(1);
    // Right under the header and before the camera, outside any one phase's block.
    const header = screen.indexOf('data-qa="selfie-verify-back"');
    expect(header).toBeGreaterThan(-1);
    expect(header).toBeLessThan(privacy);
    expect(screen.slice(header, privacy)).not.toMatch(/phase\s*(===|!==)/);
    expect(screen.indexOf("<video", privacy)).toBeGreaterThan(privacy);
    expect(screen.slice(0, privacy)).not.toContain("<video");
  });
});
