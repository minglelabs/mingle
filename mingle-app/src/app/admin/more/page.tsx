import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Ban, Gauge, Megaphone, Newspaper, Bell, Bot, Images, Layers, UsersRound, Wand2, Coins, LogOut, MessagesSquare, MessageSquareText } from "lucide-react";
import { requireAdmin } from "@/server/admin/guard";
import { loadAutoReplyStatus } from "@/server/operator-auto-reply/status";
import { logoutAdminAction } from "../_components/session-actions";
import { AdminButton, AdminCard, AdminListLink, AdminPage, AdminPageHeader } from "../_components/ui";
import { describeReplyStatus } from "../settings/_lib/reply-status-copy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "더보기" };

const MORE_LINKS = [
  { href: "/admin/posts", icon: Newspaper, title: "게시물 대량 작성", description: "운영 계정 여러 개로 글을 한 번에 올리기" },
  { href: "/admin/comments", icon: MessageSquareText, title: "운영 댓글", description: "운영 계정이 쓴 최근 댓글·답글 훑어보고 어색한 것 지우기" },
  { href: "/admin/accounts", icon: Ban, title: "계정·퇴출", description: "계정의 로그인 수단·기기·이어진 계정 보기, 영구 퇴출" },
  { href: "/admin/notices", icon: Megaphone, title: "공지", description: "홈 탭 공지 띠: 퇴출 공지와 일반 공지 올리기" },
  { href: "/admin/coins", icon: Coins, title: "해씨 (코인)", description: "유저 잔액 조회·충전·회수, 상품과 단가표, 매출·사용량" },
  { href: "/admin/conversations", icon: MessagesSquare, title: "대화록", description: "외부 사용자 ID로 대화방과 메시지 조회" },
  { href: "/admin/settings/notifications", icon: Bell, title: "알림 설정", description: "인박스 알림을 받을 내 HashChat 계정" },
  { href: "/admin/settings/auto-reply", icon: Bot, title: "AI 자동 답장", description: "N분 안에 답하지 못한 대화에 AI가 답장" },
  { href: "/admin/settings/automation", icon: Wand2, title: "자동 생성", description: "사진·계정·글 자동 생성 규칙과 수동 실행" },
  { href: "/admin/operators/avatars", icon: Images, title: "사진 검수", description: "운영 계정 프로필 사진 모아 보기·다시 만들기" },
  { href: "/admin/settings/post-reserve", icon: Layers, title: "잠재 글", description: "계정별 미리 써 둔 글과 하루 발행 비율" },
  { href: "/admin/diagnostics", icon: Gauge, title: "속도 진단", description: "운영툴이 느릴 때 어디서 시간이 걸리는지 재기" },
  { href: "/admin/operators/seed", icon: UsersRound, title: "계정 대량 생성", description: "국가별 인원을 정해 운영 계정을 한 번에 생성" },
] as const;

/** "지금: 잘 나가고 있어요 · 마지막 답장 3분 전", or null when it cannot be told. */
async function autoReplyLine(): Promise<string | null> {
  try {
    const now = new Date();
    const { headline, lastReply } = describeReplyStatus(await loadAutoReplyStatus({ now }), now);
    return `지금: ${headline} · 마지막 답장 ${lastReply}`;
  } catch {
    return null;
  }
}

export default async function AdminMorePage() {
  await requireAdmin("/admin/more");
  const replyLine = await autoReplyLine();

  return (
    <AdminPage>
      <AdminPageHeader title="더보기" />

      <AdminCard className="overflow-hidden p-0">
        <ul className="divide-y divide-slate-100">
          {MORE_LINKS.map((link) => (
            <li key={link.href}>
              <AdminListLink
                description={(link.href === "/admin/settings/auto-reply" && replyLine) || link.description}
                href={link.href}
                icon={link.icon}
                title={link.title}
              />
            </li>
          ))}
        </ul>
      </AdminCard>

      <div className="mt-4 space-y-3">
        <form action={logoutAdminAction}>
          <AdminButton block type="submit">
            <LogOut className="h-4 w-4" aria-hidden="true" />
            로그아웃
          </AdminButton>
        </form>
        <Link
          className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-semibold text-sky-700 hover:bg-sky-50"
          href="/"
          prefetch={false}
        >
          HashChat 앱으로 돌아가기
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </AdminPage>
  );
}
