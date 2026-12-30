import { describe, expect, it } from "vitest";
import { readerNameIn, readerRoomTitle, shouldAskReaderName, takeReaderNames } from "@/lib/reader-names";

const empty = () => ({ language: null, asked: false, entries: new Map() }) as Parameters<typeof takeReaderNames>[0];

describe("names as the viewer reads them", () => {
  it("draws the written-again name, and the person's own once they changed it", () => {
    const book = empty();
    expect(shouldAskReaderName(book, "li", "李伟", 0)).toBe(true);
    expect(takeReaderNames(book, ["li", "new"], { language: "ko", names: { li: { source: "李伟", text: "리웨이" } } }, 1000)).toBe(true);
    expect(readerNameIn(book, "li", "李伟")).toBe("리웨이");
    expect(readerNameIn(book, "li", "王伟")).toBe("王伟");
    expect(readerNameIn(book, "new", "Mina")).toBe("Mina");
  });

  it("asks only when there is something to write again, and not over and over", () => {
    const book = empty();
    takeReaderNames(book, ["li", "new"], { language: "ko", names: { li: { source: "李伟", text: "리웨이" } } }, 1000);
    expect(shouldAskReaderName(book, "kim", "김민지", 2000)).toBe(false);
    expect(shouldAskReaderName(book, "li", "李伟", 2000)).toBe(false);
    expect(shouldAskReaderName(book, "new", "Mina", 2000)).toBe(false);
    expect(shouldAskReaderName(book, "new", "Mina", 60_000)).toBe(true);
    // A reader whose language no name is written in is never asked about again.
    takeReaderNames(book, ["li"], { language: null, names: {} }, 3000);
    expect(readerNameIn(book, "li", "李伟")).toBe("李伟");
    expect(shouldAskReaderName(book, "x", "Mina", 9e12)).toBe(false);
  });

  it("names a room after its people, but leaves a title somebody gave it", () => {
    const members = [{ userId: "li", name: "李伟" }, { userId: "mina", name: "Mina" }];
    const nameOf = (userId: string | null | undefined, name: string | null | undefined) => ({ li: "리웨이", mina: "미나" })[userId ?? ""] ?? name ?? "";
    expect(readerRoomTitle("李伟", members.slice(0, 1), nameOf)).toBe("리웨이");
    expect(readerRoomTitle("李伟, Mina", members, nameOf)).toBe("리웨이, 미나");
    expect(readerRoomTitle("李伟, study", members, nameOf)).toBe("李伟, study");
    expect(readerRoomTitle("Hi", [], nameOf)).toBe("Hi");
  });
});
