import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sheet = readFileSync(join(process.cwd(), "src/components/contacts/phone-verify-sheet.tsx"), "utf8");

// One <button ...> opening tag, from the text that follows `marker` backwards.
function buttonTagAround(marker: string): string {
  const at = sheet.indexOf(marker);
  expect(at, marker).toBeGreaterThan(-1);
  const start = sheet.lastIndexOf("<button", at);
  return sheet.slice(start, sheet.indexOf(">\n", at));
}

describe("the phone sheet's buttons while the keyboard is up (QA 12-12: the first tap on Confirm did nothing)", () => {
  it("has one way to keep the field's focus, for both the pointer and the mouse event iOS sends", () => {
    expect(sheet).toContain("const keepFieldFocus = {");
    expect(sheet).toContain("onPointerDown: (event: SyntheticEvent) => event.preventDefault(),");
    expect(sheet).toContain("onMouseDown: (event: SyntheticEvent) => event.preventDefault(),");
  });

  it("uses it on Send code, Confirm and Resend, so the keyboard stays and the sheet does not drop under the tap", () => {
    expect(buttonTagAround("onClick={() => { if (phone) void sendCode(phone); }}")).toContain("{...keepFieldFocus}");
    expect(buttonTagAround("disabled={busy || code.length !== 6}")).toContain("{...keepFieldFocus}");
    expect(buttonTagAround("onClick={() => void sendCode(step.phone)}")).toContain("{...keepFieldFocus}");
  });

  it("still sends the code through the form, so the keyboard's own Done key works too", () => {
    expect(buttonTagAround("disabled={busy || code.length !== 6}")).toContain('type="submit"');
    expect(sheet).toContain("void confirm();");
  });
});
