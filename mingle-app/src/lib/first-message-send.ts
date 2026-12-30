import { parseFirstMessageSetupNeeds, requestFirstMessageSetup } from "@/lib/first-message-setup";

/**
 * Sends, and when the server asks for the first-message setup (someone new in
 * the room, see @/lib/first-message-setup) shows it and sends once more.
 * Closing the setup keeps the refusal, so the caller shows its usual error.
 */
export async function sendPassingFirstMessageGate(send: () => Promise<Response>): Promise<Response> {
  const response = await send();
  if (response.status !== 403) return response;
  const needs = parseFirstMessageSetupNeeds(response.status, await response.clone().json().catch(() => null));
  if (!needs || !(await requestFirstMessageSetup(needs))) return response;
  return send();
}

export async function isNotMutualFollowRefusal(response: Response): Promise<boolean> {
  const body = await response.clone().json().catch(() => null) as { error?: unknown } | null;
  return body?.error === "not_mutual_follow";
}
