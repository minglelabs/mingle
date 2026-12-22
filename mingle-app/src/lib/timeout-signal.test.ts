import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { timeoutSignal } from "./timeout-signal";

const original = AbortSignal.timeout;

afterEach(() => {
  AbortSignal.timeout = original;
  vi.useRealTimers();
});

describe("timeoutSignal", () => {
  it("still gives a signal that aborts in time on iOS 15, which has no AbortSignal.timeout", () => {
    vi.useFakeTimers();
    (AbortSignal as unknown as { timeout?: unknown }).timeout = undefined;
    const signal = timeoutSignal(10_000);
    vi.advanceTimersByTime(9_999);
    expect(signal.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect(signal.aborted).toBe(true);
  });

  it("is what every screen uses: no component calls AbortSignal.timeout itself", () => {
    const direct: string[] = [];
    const visit = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) visit(path);
        else if (/\.tsx?$/.test(entry.name) && !entry.name.includes(".test.") && readFileSync(path, "utf8").includes("AbortSignal.timeout(")) direct.push(path);
      }
    };
    for (const dir of ["src/components", "src/features"]) visit(join(process.cwd(), dir));
    expect(direct).toEqual([]);
  });
});
