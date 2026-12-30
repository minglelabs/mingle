import { UserRound } from "lucide-react";
import { buildProfileImageTransform } from "@/lib/profile-image-crop";

export type RoomMemberPhoto = {
  userId: string;
  image: string | null;
  /** In a call: they are speaking now. */
  speaking?: boolean;
  imageCropScale?: number | null;
  imageCropX?: number | null;
  imageCropY?: number | null;
};

// Corner-anchored overlap positions for a multi-member room's collage,
// capped at 4 visible photos — same "up to 4, overlapping" idea as
// LanguageRowAvatarStack (LivePhoneDemo/language-row-avatar-stack.tsx), but
// arranged in a fixed square so the room avatar keeps the exact footprint a
// solo room's generated avatar already occupies in the row, instead of
// growing wider the more members a room has.
const CLUSTER_LAYOUT: Record<number, Array<{ top: string; left: string }>> = {
  2: [
    { top: "0%", left: "0%" },
    { top: "38%", left: "38%" },
  ],
  3: [
    { top: "0%", left: "0%" },
    { top: "0%", left: "38%" },
    { top: "38%", left: "19%" },
  ],
  4: [
    { top: "0%", left: "0%" },
    { top: "0%", left: "38%" },
    { top: "38%", left: "0%" },
    { top: "38%", left: "38%" },
  ],
};
/** One photo's share of the square (34 px of the chat list's 56). */
const CLUSTER_ITEM_SHARE = 34 / 56;

/** One member's round photo (the caller clips it), placed the way they cropped it. */
export function RoomMemberFace({ member, size, iconSize, alt = "" }: { member: RoomMemberPhoto; size: number; iconSize: number; alt?: string }) {
  if (!member.image) return <UserRound size={iconSize} className="text-gray-400" aria-hidden="true" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={member.image}
      alt={alt}
      width={size}
      height={size}
      className="h-full w-full object-cover"
      draggable={false}
      style={{
        transform: buildProfileImageTransform(size, { scale: member.imageCropScale, x: member.imageCropX, y: member.imageCropY }),
      }}
    />
  );
}

/**
 * The photo of a room with two or more others: up to four faces, overlapping.
 * A 5th+ member simply isn't shown. Used by the chat list's rows and the
 * floating live room bubble.
 */
export function RoomMemberPhotoCluster({ members, size, title }: { members: readonly RoomMemberPhoto[]; size: number; title?: string }) {
  const shown = members.slice(0, 4);
  const layout = CLUSTER_LAYOUT[shown.length] ?? CLUSTER_LAYOUT[4];
  const itemSize = Math.round(size * CLUSTER_ITEM_SHARE);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} title={title} data-room-photo-cluster={shown.length}>
      {shown.map((member, index) => {
        const position = layout[index] ?? layout[layout.length - 1];
        return (
          <span
            key={member.userId}
            className={`absolute flex items-center justify-center overflow-hidden rounded-full border-2 bg-gray-100 ${member.speaking ? "border-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" : "border-white"}`}
            data-speaking={member.speaking ? "1" : undefined}
            style={{ top: position.top, left: position.left, width: itemSize, height: itemSize, zIndex: index + 1 }}
          >
            <RoomMemberFace member={member} size={itemSize} iconSize={Math.round(itemSize * 0.47)} />
          </span>
        );
      })}
    </div>
  );
}
