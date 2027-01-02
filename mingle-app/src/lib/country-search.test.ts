import { describe, expect, it } from "vitest";
import { countriesNamed, isCountryBeingTyped } from "@/lib/country-search";

describe("finding a country by its name", () => {
  it.each([
    ["JP", ["일본", "Japan", "japan ", "日本", "Japón", "japon", "Япония", "ญี่ปุ่น", "اليابان", "Jepang", "🇯🇵", "일본인", "일본 사람", "日本人"]],
    ["KR", ["한국", "대한민국", "남한", "Korea", "South Korea", "韓国", "韩国", "南韓", "Hàn Quốc", "한국인", "🇰🇷"]],
    ["US", ["미국", "US", "usa", "U.S.", "United States", "アメリカ", "美国", "Estados Unidos"]],
    ["GB", ["영국", "UK", "England", "イギリス"]],
    ["CN", ["중국", "China", "中国", "中國"]],
    ["HK", ["홍콩", "Hong Kong", "香港"]],
    ["TW", ["대만", "타이완", "台湾", "台灣", "Taiwan"]],
    ["ID", ["인도네시아", "Indonesia"]],
    ["IN", ["인도", "India"]],
    ["AU", ["호주", "Australia"]],
    ["TR", ["터키", "튀르키예", "Turkey", "Türkiye"]],
  ])("%s in the languages people write", (code, names) => {
    for (const name of names) expect([name, countriesNamed(name)]).toEqual([name, [code]]);
  });

  it("is nothing for other words", () => {
    for (const word of ["", "일", "a", "my", "ru", "yuki", "안녕하세요", "mina", "사람", "인", "🎂", "@japan"]) expect([word, countriesNamed(word)]).toEqual([word, []]);
  });

  it("follows the typing in the reader's language and English", () => {
    expect(isCountryBeingTyped("ID", "인도네", "ko")).toBe(true);
    expect(isCountryBeingTyped("ID", "indon", "ko")).toBe(true);
    expect(isCountryBeingTyped("ID", "インド", "ko")).toBe(false);
    expect(isCountryBeingTyped("JP", "일", "ko")).toBe(false);
    expect(isCountryBeingTyped("HK", "中国", "zh-CN")).toBe(false);
  });
});
