/** On the My tab's button in the tab bar: the way to one's own account stays open. */
export const PHOTO_CHANGE_FREE_ATTRIBUTE = "data-photo-change-free";

/**
 * Whether a tap by someone asked for another profile photo goes through. Only
 * My page does (the photo can be changed there too, and so can signing out and
 * deleting the account); a tap anywhere else brings up the screen.
 */
export function isTapFreeWhilePhotoChangeDue(pathname: string, target: Pick<Element, "closest"> | null): boolean {
  const [, locale, section] = pathname.split("/");
  if (locale === "admin" || section === "mypage") return true;
  return Boolean(target?.closest(`[${PHOTO_CHANGE_FREE_ATTRIBUTE}]`));
}
