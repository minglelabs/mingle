import { describe, expect, it } from "vitest";
import { edgeScrollStep, readStroke, startGridSweep, sweepSelection } from "./grid-sweep";

const order = ["a", "b", "c", "d", "e", "f"];
const list = (selection: Set<string>) => order.filter((id) => selection.has(id));

describe("picking tiles with one stroke", () => {
  it("picks everything between the first tile and the finger, in either direction", () => {
    const sweep = startGridSweep(new Set(), "c");
    expect(list(sweepSelection(sweep, order, "e"))).toEqual(["c", "d", "e"]);
    expect(list(sweepSelection(sweep, order, "a"))).toEqual(["a", "b", "c"]);
  });

  it("gives tiles their earlier state back when the finger draws back", () => {
    const sweep = startGridSweep(new Set(["d"]), "b");
    expect(list(sweepSelection(sweep, order, "f"))).toEqual(["b", "c", "d", "e", "f"]);
    expect(list(sweepSelection(sweep, order, "c"))).toEqual(["b", "c", "d"]);
  });

  it("unpicks when it starts on a picked tile", () => {
    const sweep = startGridSweep(new Set(["a", "b", "c", "f"]), "b");
    expect(list(sweepSelection(sweep, order, "d"))).toEqual(["a", "f"]);
  });

  it("leaves an up and down movement to scrolling", () => {
    expect(readStroke(2, 3)).toBeNull();
    expect(readStroke(9, 3)).toBe("sweep");
    expect(readStroke(3, -9)).toBe("scroll");
  });

  it("scrolls near the edges only, faster further out", () => {
    expect(edgeScrollStep(400, 100, 800)).toBe(0);
    expect(edgeScrollStep(110, 100, 800)).toBeLessThan(edgeScrollStep(180, 100, 800));
    expect(edgeScrollStep(790, 100, 800)).toBeGreaterThan(0);
    expect(edgeScrollStep(5_000, 100, 800)).toBe(14);
  });
});
