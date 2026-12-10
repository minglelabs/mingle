// The one place the PUBLIC conversation-share payload is shaped. Both the
// unauthenticated GET /api/conversations/shared/[shareToken] handler and the
// /s/[shareToken] page's own server render go through here, so the two can
// never drift into exposing different fields for the same link.
//
// The hard rule: nothing in here may carry an internal identifier. A share
// link is handed to strangers, so database message ids, the room id, the
// session key and — the reason this module exists — real account ids all stay
// server-side. Speakers are distinguished by an opaque per-response alias
// ('s1', 's2', … in order of first appearance) that is meaningless outside
// the one response it was generated in and cannot be correlated back to an
// account or across two snapshots of the same room.
//
// Deliberately typed structurally rather than against app-conversations'
// types: client code imports these types, and pulling a Prisma-backed module
// into the browser bundle for a type alias is not worth it.
//
// Account badges ('operator' = run by HashChat staff, 'official' = the HashChat
// team's own account) are not identifiers: they are the public label every
// surface showing that name must carry, so they pass through here.

import type { AccountBadgeKind } from "@/lib/account-badge";

import { pickSourceLanguageBubbleFlags } from "@/lib/source-language-bubble-flags";

export type PublicSpectateInviter = {
  name: string | null;
  image: string | null;
  imageCropScale: number | null;
  imageCropX: number | null;
  imageCropY: number | null;
  // Badge flags, each present only when true (see identityBadgeFlags).
  isOfficial?: true;
  isOperator?: true;
};

export type PublicSpectateUtterance = {
  id: string;
  originalText: string;
  // Display-only rendering of originalText in its Chinese variant's script;
  // present only when it differs from originalText.
  originalDisplayText?: string;
  originalLang: string;
  // Present (only as true) for mixed-language / foreign-script originals, so
  // the viewer keeps their same-language row. Not an identifier.
  sourceLanguagesMixed?: true;
  sourceTextHasForeignScript?: true;
  targetLanguages: string[];
  translations: Record<string, string>;
  translationFinalized: Record<string, boolean>;
  createdAtMs: number;
  speaker: string | null;
  speakerAvatarSeed: string | null;
  speakerAvatarIndex: number | null;
  speakerName: string | null;
  // Opaque stand-in for the sender's account: non-null exactly when the
  // message came from an identified room member, which is all the bubble
  // needs to tell a shared-room member apart from a solo-session diarized
  // speaker. Never derived from the real id.
  speakerAlias: string | null;
  speakerImage: string | null;
  // The sender's account badge, present only when they carry one.
  speakerBadge?: string;
  // The sender's 국적 for the avatar flag, present only when known.
  speakerCountry?: string;
};

export type PublicSpectateSnapshot = {
  conversation: { title: string };
  // The sharer's already-public profile card (what the /s/ page renders in
  // its invite banner), resolved server-side so the payload never has to
  // carry their account id for a client to look them up with.
  sharedBy: PublicSpectateInviter | null;
  utterances: PublicSpectateUtterance[];
  // Present (true) only when a HashChat-run account was an active member at
  // the snapshot: the page then shows the same disclosure as the room.
  operatorDisclosure?: true;
};

type ShareSnapshotUtteranceInput = {
  originalText: string;
  originalDisplayText?: string;
  originalLang: string;
  sourceLanguagesMixed?: boolean;
  sourceTextHasForeignScript?: boolean;
  targetLanguages: string[];
  translations: Record<string, string>;
  translationFinalized: Record<string, boolean>;
  createdAtMs: number;
  speaker: string | null;
  speakerAvatarSeed: string | null;
  speakerAvatarIndex: number | null;
  speakerName: string | null;
  speakerUserId: string | null;
  speakerImage: string | null;
  speakerBadge?: string;
  speakerCountry?: string;
};

type ShareSnapshotInput = {
  conversation: { title: string };
  utterances: ShareSnapshotUtteranceInput[];
  operatorDisclosure?: boolean;
};

export function toPublicSpectateUtterances(
  utterances: readonly ShareSnapshotUtteranceInput[],
): PublicSpectateUtterance[] {
  // Aliases are assigned per call, in first-appearance order, so the same
  // account gets a different alias in the next response — there is nothing
  // stable here to join on.
  const aliasByUserId = new Map<string, string>();

  return utterances.map((utterance, index) => {
    let speakerAlias: string | null = null;
    if (utterance.speakerUserId) {
      const existingAlias = aliasByUserId.get(utterance.speakerUserId);
      if (existingAlias) {
        speakerAlias = existingAlias;
      } else {
        speakerAlias = `s${aliasByUserId.size + 1}`;
        aliasByUserId.set(utterance.speakerUserId, speakerAlias);
      }
    }

    return {
      // The viewer only needs a React key; do not expose database message IDs.
      id: `snapshot-message-${index}`,
      originalText: utterance.originalText,
      ...(utterance.originalDisplayText && utterance.originalDisplayText !== utterance.originalText
        ? { originalDisplayText: utterance.originalDisplayText }
        : {}),
      originalLang: utterance.originalLang,
      ...pickSourceLanguageBubbleFlags(utterance),
      targetLanguages: utterance.targetLanguages,
      translations: utterance.translations,
      translationFinalized: utterance.translationFinalized,
      createdAtMs: utterance.createdAtMs,
      speaker: utterance.speaker,
      speakerAvatarSeed: utterance.speakerAvatarSeed,
      speakerAvatarIndex: utterance.speakerAvatarIndex,
      speakerName: utterance.speakerName,
      speakerAlias,
      speakerImage: utterance.speakerImage,
      ...(utterance.speakerBadge ? { speakerBadge: utterance.speakerBadge } : {}),
      ...(utterance.speakerCountry ? { speakerCountry: utterance.speakerCountry } : {}),
    };
  });
}

export function toPublicSpectateSnapshot(
  state: ShareSnapshotInput,
  sharedBy: PublicSpectateInviter | null,
): PublicSpectateSnapshot {
  return {
    conversation: { title: state.conversation.title },
    sharedBy,
    utterances: toPublicSpectateUtterances(state.utterances),
    ...(state.operatorDisclosure === true ? { operatorDisclosure: true as const } : {}),
  };
}
