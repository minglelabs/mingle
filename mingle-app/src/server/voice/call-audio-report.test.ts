import { describe, expect, it } from "vitest";
import { readCallAudioReport } from "@/server/voice/call-audio-report";

describe("the echo canceller's report of a call", () => {
  it("keeps counts and iOS names, and nothing else", () => {
    expect(readCallAudioReport({ checks: 12, unasked: 3, off: 2, repairs: 1, repaired: 1, output: "Speaker", mode: "AVAudioSessionModeVideoChat", offWith: "Speaker/AVAudioSessionModeDefault", extra: "x" }))
      .toEqual({ checks: 12, unasked: 3, off: 2, repairs: 1, repaired: 1, output: "Speaker", mode: "AVAudioSessionModeVideoChat", offWith: "Speaker/AVAudioSessionModeDefault" });
    expect(readCallAudioReport({ checks: 1, off: 0, repairs: 0, repaired: 0, output: "Nam's\nAirPods" })).toEqual({ checks: 1, off: 0, repairs: 0, repaired: 0 });
  });

  it("is nothing for older apps and for anything odd", () => {
    for (const value of [undefined, null, "x", {}, { checks: "1", off: 0, repairs: 0, repaired: 0 }, { checks: -1, off: 0, repairs: 0, repaired: 0 }]) {
      expect(readCallAudioReport(value)).toBeNull();
    }
  });
});
