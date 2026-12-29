/** Someone was followed or unfollowed on a profile that lies over a list with the same person in it. */
export const FOLLOW_CHANGE_EVENT = "mingle:follow-change";

export type FollowChange = { userId: string; isFollowing: boolean };

export function announceFollowChange(change: FollowChange): void {
  window.dispatchEvent(new CustomEvent<FollowChange>(FOLLOW_CHANGE_EVENT, { detail: change }));
}
