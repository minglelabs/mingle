// Notifications sent by the HashChat team: no actor user, text in `body`.
// sign_in_attached: another sign-in method or number was attached to the account (docs/one-account-per-person.md).
// post_removed: staff took the user's post down for breaking the community rules (`targetId` is the post).
export const TEAM_NOTIFICATION_TYPES = ["feedback_reply", "report_reply", "report_status", "sign_in_attached", "post_removed"] as const;
export type TeamNotificationType = (typeof TEAM_NOTIFICATION_TYPES)[number];

// Everything the in-app notification list shows.
// contact_joined: a friend whose number is in the recipient's synced contacts joined (src/server/contacts/contact-joined.ts).
// voice_room_invite: somebody invited the recipient to a voice room; `targetId` is the room, `body` its title (src/server/voice/voice-room-invite.ts).
export const IN_APP_NOTIFICATION_TYPES = ["follow", "contact_joined", "voice_room_invite", ...TEAM_NOTIFICATION_TYPES] as const;

// The statuses a report_status notification is sent for (its `body`).
export const NOTIFIED_REPORT_STATUSES = ["resolved", "rejected"] as const;
export type NotifiedReportStatus = (typeof NOTIFIED_REPORT_STATUSES)[number];

export function isTeamNotificationType(value: unknown): value is TeamNotificationType {
  return TEAM_NOTIFICATION_TYPES.includes(value as TeamNotificationType);
}

export function isNotifiedReportStatus(value: unknown): value is NotifiedReportStatus {
  return NOTIFIED_REPORT_STATUSES.includes(value as NotifiedReportStatus);
}
