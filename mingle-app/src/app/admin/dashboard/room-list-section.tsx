import Link from "next/link";
import type { AdminDashboardDateRange } from "@/lib/admin-dashboard-metrics";
import {
  ADMIN_ROOM_LIST_LIMIT,
  formatSttDuration,
  loadAdminRoomList,
  type AdminRoomKind,
  type AdminRoomList,
  type AdminRoomListPerson,
  type AdminRoomListRow,
} from "@/server/admin/room-list";
import { DashboardSpinner } from "./dashboard-spinner";

/** Starts the query without awaiting it; the section awaits it inside its own Suspense boundary. */
export function startRoomListLoad(range: AdminDashboardDateRange): Promise<AdminRoomList> {
  const load = loadAdminRoomList(range);
  load.catch((error: unknown) => console.error("[admin-dashboard] room_list_failed", error));
  return load;
}

const DATE_FORMAT = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const KIND_LABELS: Record<AdminRoomKind, string | null> = {
  chat: null,
  open: "오픈방",
  voice: "음성방",
  duo_call: "1:1 통화",
};

function Tag({ children, tone = "slate" }: { children: string; tone?: "slate" | "amber" | "rose" | "sky" }) {
  const tones = {
    slate: "bg-slate-100 text-slate-600",
    amber: "bg-amber-100 text-amber-800",
    rose: "bg-rose-100 text-rose-700",
    sky: "bg-sky-100 text-sky-700",
  } as const;
  return <span className={`inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[11px] font-semibold ${tones[tone]}`}>{children}</span>;
}

function Person({ person }: { person: AdminRoomListPerson }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <Link href={`/admin/accounts/${encodeURIComponent(person.id)}`} className="truncate font-semibold text-sky-700">
        {person.name}
      </Link>
      {person.isOperator ? <Tag tone="amber">운영</Tag> : null}
      {person.left ? <Tag>나감</Tag> : null}
    </span>
  );
}

function roomHref(row: AdminRoomListRow): string | null {
  if (!row.owner.externalUserId) return null;
  return `/admin/conversations?${new URLSearchParams({ userId: row.owner.externalUserId, channelId: row.id }).toString()}`;
}

function RoomCard({ row }: { row: AdminRoomListRow }) {
  const href = roomHref(row);
  const kindLabel = KIND_LABELS[row.kind];
  const title = row.title.trim() || "(이름 없음)";
  return (
    <li className="min-w-0 px-4 py-3" data-qa="admin-room-row">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {href
          ? <Link href={href} className="min-w-0 break-words text-sm font-semibold text-slate-900 underline-offset-2 hover:underline">{title}</Link>
          : <span className="min-w-0 break-words text-sm font-semibold text-slate-900">{title}</span>}
        {kindLabel ? <Tag tone="sky">{kindLabel}</Tag> : null}
        {row.usedOnLaterDay ? <Tag tone="amber">다른 날에도 사용</Tag> : null}
        {row.isDeleted ? <Tag tone="rose">삭제됨</Tag> : null}
      </div>
      <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-600">
        <Person person={row.owner} />
        {row.others.length === 0 ? (
          <span className="text-slate-500">{row.pendingInviteeCount > 0 ? `혼자 (초대 ${row.pendingInviteeCount}명, 아직 메시지 없음)` : "혼자"}</span>
        ) : (
          <>
            <span className="text-slate-400">→</span>
            {row.others.map((person) => <Person key={person.id} person={person} />)}
          </>
        )}
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <div>
          <dt className="text-slate-500">STT</dt>
          <dd className="font-semibold tabular-nums text-slate-900">{formatSttDuration(row.sttSeconds)}</dd>
        </div>
        <div>
          <dt className="text-slate-500">메시지</dt>
          <dd className="font-semibold tabular-nums text-slate-900">{row.messageCount.toLocaleString("ko-KR")}개</dd>
        </div>
        <div>
          <dt className="text-slate-500">탈퇴 직행</dt>
          <dd className={`font-semibold tabular-nums ${row.exits > 0 ? "text-rose-700" : "text-slate-900"}`}>{row.exits}명</dd>
        </div>
        <div>
          <dt className="text-slate-500">만든 때</dt>
          <dd className="tabular-nums text-slate-900">{DATE_FORMAT.format(new Date(row.createdAt))}</dd>
        </div>
      </dl>
      {row.lastMessageAt ? (
        <p className="mt-1 text-[11px] text-slate-500">마지막 메시지 {DATE_FORMAT.format(new Date(row.lastMessageAt))}</p>
      ) : null}
    </li>
  );
}

export function RoomListSectionFallback() {
  return (
    <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-10 shadow-sm">
      <DashboardSpinner />
    </div>
  );
}

/** Rooms made in the range, newest first: who opened it with whom, its name, STT time and message count. */
export async function RoomListSection({ loadPromise }: { loadPromise: Promise<AdminRoomList> }) {
  let list: AdminRoomList;
  try {
    list = await loadPromise;
  } catch {
    return (
      <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-6 text-center text-sm text-rose-700">
        대화방 목록을 불러오지 못했습니다.
      </p>
    );
  }
  if (list.rows.length === 0) {
    return (
      <p className="rounded-xl border border-slate-200 bg-white px-3 py-6 text-center text-sm text-slate-500 shadow-sm">
        이 기간에 만들어진 대화방이 없습니다.
      </p>
    );
  }
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm">
      <p className="border-b border-slate-200 px-4 py-2 text-xs text-slate-500">
        {list.truncated ? `최근 ${ADMIN_ROOM_LIST_LIMIT}개만 보여 줍니다. 기간을 줄이면 그 기간 것만 나옵니다.` : `${list.rows.length}개`}
      </p>
      <ul className="divide-y divide-slate-100">
        {list.rows.map((row) => <RoomCard key={row.id} row={row} />)}
      </ul>
    </div>
  );
}
