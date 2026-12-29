import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { buildTotals } from "@/lib/admin-dashboard-totals";
import { buildTalk } from "@/lib/admin-dashboard-talk";
import { TalkBlock, TotalsBlock } from "./totals-section";

const DAYS = ["2026-12-27", "2026-12-28", "2026-12-29"];
const ROWS = [
  { day: "2026-11-01", all: 1000, part: 300 },
  { day: "2026-12-27", all: 5, part: 2 },
  { day: "2026-12-29", all: 7, part: 3 },
];
const definition = { key: "rooms", label: "대화방", partLabel: "2명 이상", color: "#0284c7" } as const;

it("counts each day, and the running total from the very first one", () => {
  const { all, part } = buildTotals(ROWS, DAYS);
  expect(all.daily.map((point) => point.value)).toEqual([5, 0, 7]);
  expect(all.cumulative.map((point) => point.value)).toEqual([1005, 1005, 1012]);
  expect([all.total, all.range, all.today]).toEqual([1012, 12, 7]);
  expect([part.total, part.range, part.today]).toEqual([305, 5, 3]);
});

it("shows the total, the range and today, with a daily and a cumulative chart", async () => {
  const html = renderToStaticMarkup(await TotalsBlock({ definition, load: Promise.resolve(buildTotals(ROWS, DAYS)), days: 30 }));
  for (const text of ["1,012", "2명 이상 305", "최근 30일", ">12<", "오늘", ">7<", "일일 대화방", "누적 대화방", "전체"]) expect(html).toContain(text);
  expect(html).not.toContain("평균");
});

it("shows how much members talk to each other: messages, rooms and people", async () => {
  const talk = buildTalk([{ day: "2026-12-29", messages: 40, messagesAnswered: 31, rooms: 9, roomsAnswered: 4, people: 12, peopleAnswered: 8 }], DAYS);
  expect([talk.messages.part.today, talk.rooms.all.today, talk.people.part.today]).toEqual([31, 9, 8]);
  const html = renderToStaticMarkup(await TalkBlock({ load: Promise.resolve(talk), days: 30 }));
  for (const text of ["누적 메시지", "답장 있음 31", "일일 메시지", "일일 대화한 방", "일일 대화한 사람"]) expect(html).toContain(text);
  expect(renderToStaticMarkup(await TalkBlock({ load: Promise.reject(new Error("timeout")), days: 30 }))).toContain("불러오지 못했습니다");
});

it("keeps a failure in its own place", async () => {
  const load = Promise.reject(new Error("timeout"));
  expect(renderToStaticMarkup(await TotalsBlock({ definition, load, days: 30 }))).toContain("불러오지 못했습니다");
});
