'use client'

import ConversationImageComposer, { type ConversationImageComposerEarphoneMode, type ConversationImageComposerVoiceTalk } from './ConversationImageComposer'
import MessageMediaDialog from './MessageMediaDialog'
import EarphoneModeNoticeContent from './EarphoneModeNotice'
import EarphoneCaptureSourceNoticeContent, { type EarphoneListeningNoticeResult } from './EarphoneCaptureSourceNotice'
import { voiceTalkCopy } from '@/i18n/voice-talk-copy'
import { voiceStageCopy } from '@/i18n/voice-stage-copy'
import { useHeldRoomTopHeight, useStillRowsUnderRoomTop } from './use-still-room-top'
import MessageSearchPanel from './MessageSearchPanel'
import { messageSearchCopy } from '@/i18n/message-search-copy'
import { clearMessageJump, MESSAGE_JUMP_EVENT, peekMessageJump } from '@/lib/message-jump'
import type { MessageSearchHit } from '@/lib/message-search'
import { readerRoomTitle, useReaderNames } from '@/lib/reader-names'
import LeftPersonDialog, { type LeftPerson } from './LeftPersonDialog'
import { takeVoiceTalkDefault } from '@/lib/voice-talk-defaults'
import { visibleVoiceTalkNotices, type VoiceTalkNotice } from '@/lib/voice-talk-notice'
import { EarphoneMicrophoneSettingControl } from './EarphoneMicrophoneSetting'
import LanguageRadioOption from './LanguageRadioOption'

import { compareUtteranceOrder, utteranceOrderTime } from './utterance-order'
import { resolveFirstUnreadUtteranceId, shouldAnchorConversationEntry } from './live-phone-demo.scroll.logic'
import { resolveAccessibilityCopy } from '@/i18n/accessibility-copy'
import { MessageReplyComposerBar, MessageReplyProvider } from './MessageReply'
import { PinyinReaderProvider } from './PinyinText'
import SpeechLengthCard from '@/components/LivePhoneDemo/SpeechLengthCard'
import { resolveFirstRunCopy } from '@/i18n/first-run-copy'
import { captureMingleClientEvent } from '@/lib/posthog-client'
import SpeechLengthScale from '@/components/LivePhoneDemo/SpeechLengthScale'
import {
  DEFAULT_SPEECH_LENGTH_LEVEL,
  RECOMMENDED_SPEECH_LENGTH_LEVEL,
  SPEECH_LENGTH_SIMPLE_LEVELS,
  isExactSpeechLengthLevel,
  simpleSpeechLengthLevel,
  matchSpeechLengthLevel,
  resolveSpeechLengthPreferences,
  shouldShowSpeechLengthCard,
  type SpeechLengthPreferences,
  type SpeechLengthLevel,
} from '@/lib/speech-length'
import type { MessageReplyReference } from '@/lib/message-reply'
import {
  arePlaybackKeyListsEqual,
  buildOriginalBubblePlaybackKey,
  buildTranslationBubblePlaybackKey,
  groupBubbleTtsIndicatorsByUtterance,
  resolveBubbleTtsIndicatorKeys,
} from './live-phone-demo.bubble-tts-indicator'
import {
  getEarphoneModePreferenceServerSnapshot,
  EARPHONE_MODE_PREFETCH_LIMIT,
  EARPHONE_MODE_STREAM_PREFETCH_LIMIT,
  getEarphoneModePreferenceSnapshot,
  keepManualTtsQueueItems,
  resolveEarphoneModeGate,
  resolveEarphoneModeReadLanguage,
  resolveEarphoneModeToggle,
  shouldStopCurrentClipOnEarphoneFallingEdge,
  shouldTreatNativeTtsPostAsStart,
  subscribeEarphoneModePreference,
  writeEarphoneModeEnabled,
  type EarphoneModeDisplayContext,
  type EarphoneModeReadLanguagePick,
  readEarphoneModeSessionPick,
  writeEarphoneModeSessionPick,
} from './live-phone-demo.earphone-mode.logic'
import {
  EarphoneAutoReadController,
  type EarphoneAutoReadDispatchItem,
  type EarphoneAutoReadSnapshot,
} from './live-phone-demo.earphone-auto-read'
import { applyNativeTtsEvent, isNativeTtsEventForActiveClip, type NativeTtsEventDetail } from './live-phone-demo.native-tts-events'
import {
  confirmNativeEarphonesConnected,
  getNativeAudioRouteServerSnapshot,
  getNativeAudioRouteSnapshot,
  isNativeAudioRouteSupported,
  markNativeAudioRouteDisconnected,
  requestNativeAudioRoute,
  subscribeNativeAudioRoute,
} from '@/lib/native-audio-route'
import {
  getDeviceAudioOptInServerSnapshot,
  getDeviceAudioOptInSnapshot,
  getNativeDeviceAudioCapabilityServerSnapshot,
  getNativeDeviceAudioCapabilitySnapshot,
  getSttCaptureSourcePickServerSnapshot,
  getSttCaptureSourcePickSnapshot,
  readCachedNativeShellCapabilities,
  resolveEffectiveSttCaptureSource,
  resolveNativeDeviceAudioSupported,
  setDeviceAudioOptIn,
  setSttCaptureSourcePick,
  shouldPlayTtsViaNativeShell,
  subscribeDeviceAudioOptIn,
  subscribeNativeDeviceAudioCapability,
  subscribeSttCaptureSourcePick,
} from '@/lib/native-device-audio'
import {
  getEarphoneMicrophonePickServerSnapshot,
  getEarphoneMicrophonePickSnapshot,
  getNativeEarphoneMicrophoneCapabilityServerSnapshot,
  getNativeEarphoneMicrophoneCapabilitySnapshot,
  readEarphoneCaptureSourceAnswer,
  resolveEarphoneMicrophoneEnabled,
  resolveEarphoneListeningNotice,
  subscribeEarphoneMicrophonePick,
  subscribeNativeEarphoneMicrophoneCapability,
  writeEarphoneCaptureSourceAnswer,
  writeEarphoneMicrophonePick,
} from '@/lib/native-earphone-microphone'
import {
  NATIVE_TTS_STREAM_WATCHDOG_TIMEOUT_MS,
  estimateTtsAudioDurationMs,
  resolveNativeTtsWatchdogTimeoutMs,
} from '@/lib/tts-audio-duration'
import {
  isStreamingTtsClip,
  parseNativeTtsStreamCapability,
  parseStreamedPcmSampleRate,
  readStreamingTtsResponse,
  resolveTtsClipBlob,
  type StreamingTtsClip,
  type TtsClipAudio,
} from './tts-stream-clip'
import { TtsAgentTextScheduler } from './tts-agent-text'
import { applyCoinBalanceFromHeaders, isCoinBillingActive, isUsageFree, notifyCoinsExhausted, openCoinStore, showsCoinBalance, useCoinWallet } from '@/lib/coin-wallet-client'
import { showCoinRateToast } from '@/lib/coin-rate-toast'
import { fillCoinCopy, getCoinCopy } from '@/i18n/coin-copy'
import { formatCoinCount } from '@/components/coins/coin-balance-chip'
import HashSeedIcon from '@/components/coins/hash-seed-icon'
import CoinRoomBanner from '@/components/coins/coin-room-banner'
import { resolveLivePhoneDemoEarphoneModeCopy } from '@/i18n/live-phone-demo-earphone-mode-copy'

import { memo, useState, useRef, useEffect, useLayoutEffect, useImperativeHandle, forwardRef, useCallback, useMemo, useId, useSyncExternalStore, type CSSProperties, type ChangeEvent, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useSession } from 'next-auth/react'
import { EXPECTED_ACCOUNT_HEADER } from '@/lib/request-account-guard'
import { AudioLines, Mic, Loader2, ChevronDown, Check, Menu, LogOut, Trash2, ChevronLeft, Share, ChevronRight, Keyboard, Users, Instagram, PictureInPicture2, Phone, Image as ImageIcon, RotateCw, Headphones, ScreenShare, Volume2, UserRound, UserPlus, Link2, MonitorPlay, Search } from 'lucide-react'
import ConversationParticipantsPanel from '@/components/LivePhoneDemo/conversation-participants-panel'
import InviteFriendsScreen from '@/components/invite-friends-screen'
import SlideSurface, { isNativeEdgeSwipeSuppressed } from '@/components/slide-surface'
import { CONVERSATION_HISTORY_ROUTE_STATE_KEY } from '@/components/conversation-list.logic'
import { DEFAULT_LOCALE, type AppDictionary } from '@/i18n'
import { resolveAppSupportedLocaleTag } from '@/i18n/mingle-locales'
import { toast } from 'sonner'
import { buildInviteSharedLinkMessage } from '@/i18n/invite-ticket-copy'
import { resolveInviteMessageLocale } from '@/lib/invite-message-locale'
import { useOwnInviteCode } from '@/lib/own-invite-code'
import { keptDateTimeFormat, keptRelativeTimeFormat } from '@/lib/kept-intl-format'
import { RETRANSLATE_TIP_SHOWN_STORAGE_KEY, messageRetranslateCopy } from '@/lib/message-retranslate'
import PhoneFrame from './PhoneFrame'
import ChatBubble from './ChatBubble'
import { useNoTextSelectionInRoom } from './room-text-selection'
import type { Utterance } from './ChatBubble'
import { PhotoTranslationProvider } from './photo-translation-context'
import { ConversationImageGalleryProvider } from './conversation-image-gallery-context'
import { collectConversationImages } from './conversation-image-gallery.logic'
import { resolveLatestUtteranceReport, type LatestUtteranceReport } from './latest-utterance-report'
import {
  buildTargetLanguagesForUtterance,
  createDisplayLanguageResolver,
  findDisplayTranslation,
  resolveInitialDisplayLanguage,
  resolveOriginalDisplayText,
  type DisplayLanguageResolver,
} from './ChatBubble'
import LanguageSelector from './LanguageSelector'
import { useLanguageSelectorNavigation } from './use-language-selector-navigation'
import ConversationEmptyState from './ConversationEmptyState'
import ConversationPeerProfileCard from './ConversationPeerProfileCard'
import { flushSync } from 'react-dom'
import { resolveVoiceMessageCopy } from '@/i18n/voice-message-copy'
import type { VoiceRecording } from '@/lib/voice-message-recorder'
import VoiceMessageBar from './VoiceMessageBar'
import { OutgoingVoiceMessageRows, outgoingVoicesToShow, useOutgoingVoiceMessages } from './outgoing-voice-messages'
import { listenForTapOutside } from './tap-outside'
import ChatActionPanel, { ChatActionPlusButton, resolveChatActionPanelHeightPx, type ChatActionPanelItem } from './ChatActionPanel'
import { resolveConversationImageCopy } from '@/i18n/conversation-image-copy'
import { shouldShowConversationEmptyState } from './conversation-empty-state.logic'
import ChatAccountBadge from './ChatAccountBadge'
import { labelNameWithAccountBadge, resolveRoomAccountBadge } from './chat-account-badge.logic'
import { resolveAccountBadge } from '@/lib/account-badge'
import type { ConversationChannelOtherMember, ConversationChannelSummary } from '@/lib/app-conversations'
import {
  mergeConversationMemberProfiles,
  type ConversationMemberProfile,
} from '@/components/conversation-member-profile-cache'
import {
  buildLanguageSelectorButtonCodes,
  resolveLanguageSelectorOthersOnlyLanguages,
  resolveLanguageSelectorOwnSelectedLanguages,
  resolveLanguageSelectorUnionAfterOwnLanguagesChange,
} from './language-selector.logic'
import TranslationBubbleRow from './TranslationBubbleRow'
import LanguageFlag from '@/components/language-flag'
import { fillSpeakerCountries } from './speaker-country'
import useRealtimeSTT from './useRealtimeSTT'
import { buildStorageKey, getOrCreateSessionKey, getOrCreateTrackingUserId, mergeDisplayUtterances, type ConversationInviteNotice, type ConversationLeaveNotice, type SttStopSource } from './use-realtime-stt'
import MingleWordmark from '@/components/mingle-wordmark'
import { buildClientApiPath, clientApiNamespace, namespaceSupportsSpeakerMode } from '@/lib/api-contract'
import { buildConversationShareUrl } from '@/lib/conversation-share-link'
import { useTtsSettings } from '@/context/tts-settings'
import { useDeviceAudioCaptureSwitch } from '@/context/device-audio-capture-switch'
import {
  DEFAULT_STT_LANGUAGES,
  MAX_STT_LANGUAGE_SELECTION,
  canonicalizeSttLanguageCode,
  deriveDefaultSttLanguagesForLocale,
  getSttLanguageDisplayName,
  sanitizeSttLanguageSelection,
  sanitizeSttLanguageUnion,
} from '@/lib/stt-languages'
import {
  DEFAULT_INPUT_MODE,
  DEFAULT_SONIOX_ENDPOINT_MAX_DELAY_MS,
  DEFAULT_SONIOX_ENDPOINT_TUNING_STEP,
  MAX_SONIOX_SILENCE_MS,
  MIN_SONIOX_SILENCE_MS,
  DEFAULT_SONIOX_SILENCE_MS,
  DEFAULT_TEXT_SIZE_LEVEL,
  LS_KEY_AD_BANNER_POSITION,
  LS_KEY_INPUT_MODE,
  LS_KEY_LANGUAGES,
  LS_KEY_SPEECH_LANGUAGES,
  LS_KEY_TEXT_SIZE_LEVEL,
  LS_KEY_TRANSLATION_LANGUAGES_LINKED,
  normalizeLivePhoneDemoAdBannerPosition,
  type LivePhoneDemoInputMode,
  readPersistedLivePhoneDemoPreferences,
  resolveDisplayedLivePhoneDemoAdBannerPosition,
  type LivePhoneDemoAdBannerPosition,
} from './live-phone-demo.preferences'
import {
  buildAccountPreferencesPatchBody,
  buildHydratedAccountPreferences,
  keepDeviceAccountPreferences,
  commitAccountPreferencesEdit,
  flushCachedAccountPreferences,
  reconcileAccountPreferencesHydration,
  subscribeAccountPreferences,
  DEFAULT_ECHO_ALLOWED,
  DEFAULT_SPEAKER_ENABLED,
  readCachedAccountPreferencesSnapshot,
  writeCachedAccountPreferences,
  resolveAccountPreferencesSyncRetryDelayMs,
  serializeAccountPreferencesSyncState,
  shouldRetryAccountPreferencesSync,
  shouldScheduleAccountPreferencesSync,
  shouldSendTranslationModelPreference,
  resolveRequestTtsModel,
  type AccountPreferencesResponse,
  type AccountPreferencesCacheIdentity,
  type LivePhoneDemoAccountPreferences,
  SttSegmentationMode,
  DEFAULT_STT_SEGMENTATION_MODE,
  DEFAULT_STT_SEGMENTATION_PREFERENCE,
} from './live-phone-demo.account-preferences'
import {
  DEFAULT_BUBBLE_DISPLAY_MODE,
  type LivePhoneDemoBubbleDisplayMode,
} from './live-phone-demo.bubble-display'
import { resolveLivePhoneDemoBubbleDisplayCopy } from './live-phone-demo.bubble-display-copy'
import {
  isLivePhoneDemoMessageGroupContinuation,
  resolveLivePhoneDemoMessageSpacingClass,
} from './live-phone-demo.message-spacing'
import {
  DEFAULT_SELECTABLE_TRANSLATION_MODEL,
  TRANSLATION_MODEL_OPTIONS,
  type TranslationModelBadge,
  type UserSelectableTranslationModel,
} from '@/lib/translation-models'
import {
  DEFAULT_SELECTABLE_TTS_MODEL,
  TTS_MODEL_OPTIONS,
  type UserSelectableTtsModel,
} from '@/lib/tts-models'
import { isLegacySonioxSilenceSliderNamespace } from '@/lib/api-namespace-version'
import { requestNativeBannerZone } from '@/lib/native-banner-zone'
import {
  buildNativeShareTargetDonation,
  getPendingNativeShareVersion,
  postNativeShareTargetDonate,
  postNativeShareTargetRemove,
  subscribePendingNativeShare,
  takePendingNativeShareText,
} from '@/lib/native-share-inbox'
import { reportUiDiagnostic } from '@/lib/ui-diagnostics'
import { unreadDividerLabel } from '@/i18n/unread-divider-copy'
import {
  AUTO_SCROLL_BOTTOM_THRESHOLD_PX,
  JUMP_TO_LATEST_MS,
  resolveChatBoxResizeScrollTop,
  INITIAL_SCROLL_METRICS,
  LIVE_GROWTH_FOLLOW_MODE,
  USER_DETACH_REATTACH_DISTANCE_PX,
  LIVE_DEMO_SCROLL_HANDLER_MEASUREMENT_COUNTER,
  LIVE_DEMO_SCROLL_HANDLER_MEASUREMENT_SAMPLE_TARGET,
  LIVE_DEMO_SCROLL_MEASUREMENT_STORAGE_KEY,
  SCROLL_TO_BOTTOM_BUTTON_THRESHOLD_PX,
  areScrollMetricsEqual,
  createAutoScrollScheduler,
  deriveLateMessageHeightChangeEffectAboveViewportAnchor,
  deriveLivePhoneDemoScrollMetrics,
  deriveNewMessageAutoScrollState,
  deriveScrollAutoFollowState,
  deriveScrollUiVisibility,
  readLivePhoneDemoScrollHandlerMeasurement,
  recordLivePhoneDemoScrollHandlerMeasurement,
  resolveLateMessageHeightChangeAnchorScrollTop,
  resolveRowReflowScrollTop,
  didExistingRowsReflow,
  resolveLiveGrowthRollScrollTop,
  resolveUserDetachedFromBottom,
  resolveLivePhoneDemoScrollMeasurementCounter,
  resolveNewMessageAutoScrollTargetTop,
  resolveScrollViewportAnchorSnapshot,
  resolveTopVisibleScrollDateLabelAnchor,
  resolvePrependScrollAnchorTop,
  shouldCapturePrependScrollTopSnapshot,
  shouldReadPrependScrollHeightForSnapshot,
  shouldUpdateScrollDateLabelState,
  type ChatScrollMessageCountSnapshot,
  type LateMessageHeightChangeEffectAboveViewportAnchor,
  type LivePhoneDemoScrollHandlerMeasurementSnapshot,
  type LivePhoneDemoScrollHandlerMeasurementState,
  type LivePhoneDemoScrollMetrics,
  type ScrollDateLabelAnchor,
  type ScrollViewportAnchorSnapshot,
} from './live-phone-demo.scroll.logic'
import {
  NATIVE_UI_EVENT,
  isNativeUiBridgeEnabledFromSearch,
  parseNativeUiBannerLayoutDetail,
  readCachedNativeUiBannerLayout,
  resolveNativeBottomBarBannerClearancePx,
  shouldEnableNativeDebugWebViewRemount,
  type NativeUiBannerLayoutEventDetail,
} from './live-phone-demo.native-ui.logic'
import {
  DEFAULT_NATIVE_APP_UPDATE_DETAIL,
  NATIVE_APP_UPDATE_EVENT,
  parseNativeAppUpdateDetail,
  readRequestedApiNamespaceFromSearch,
  resolveNativeAppTrackingContext,
  resolveNativeAppUpdateCopy,
  type NativeAppUpdateDetail,
} from './live-phone-demo.app-update.logic'
import {
  NativeAppUpdateCard,
  openNativeAppUpdateStore,
  resolveNativeAppUpdateCardContent,
} from '@/components/native-app-update-card'
import { resolveConversationExportCopy } from '@/i18n/conversation-export-copy'
import { fetchConversationExport, shareConversationExport } from './conversation-export.client'
import WatchTogetherPanel from './WatchTogetherPanel'
import { useWatchTogether } from './use-watch-together'
import { watchTogetherCopy } from '@/i18n/watch-together-copy'
import VoiceTalkPanel, {
  type VoiceTalkCaptionLine,
  isVoiceTalkAvailable,
  closeVoiceTalk,
  joinVoiceTalk,
  resolveVoiceTalkButtonPress,
  resolveVoiceTalkMic,
  setVoiceTalkInterpret,
  setVoiceTalkListen,
  setVoiceTalkListenLang,
  setVoiceTalkMic,
} from './VoiceTalkPanel'
import HashRushRoomLayer from '@/features/hash-rush/HashRushRoomLayer'
import { VoiceTalkRoomContext, type VoiceTalkRoomState } from './voice-talk-room-context'
import { awaitedVoiceCallMessageId, voiceCallMessageOf, resolveJoiningVoiceCallId, VOICE_CALL_MESSAGE_CHECKS_MS } from '@/lib/voice-call-message'
import { takeVoiceRoomEntry } from '@/lib/voice-room-entry'
import { takePostCallEntry } from '@/lib/post-call'
import { DuoCallSelfFace } from './DuoCallStage'
import type { VoiceTalkParticipantChip } from './VoiceTalkParticipantStrip'
import { HashRushRoomContext, type HashRushRoomState } from './hash-rush-room-context'
import { HashRushRoomPrompts, useHashRushRoomGame } from './HashRushRoomPrompts'
import { shouldOfferHashRushInvite } from '@/lib/hash-rush-message'
import { HashRushQuickChatBar } from '@/features/hash-rush/QuickChatBar'
import type { HashRushChatEntry, HashRushRoomChat } from '@/features/hash-rush/room-chat'
import { isHashRushGameConfigured } from '@/features/hash-rush/config'
import { hashRushInviteCopy } from '@/features/hash-rush/invite-copy'
import HashRushMenuPage from '@/features/hash-rush/HashRushMenuPage'
import HashRushHowToPage from '@/features/hash-rush/HashRushHowToPage'
import HashRushRankingPage from '@/features/hash-rush/HashRushRankingPage'
import HashRushRoomsPage from '@/features/hash-rush/HashRushRoomsPage'
import { HASH_RUSH_PAGE_URL, HASH_RUSH_SERVER } from '@/features/hash-rush/config'
import { buildVoiceCaptionClientMessageId, voiceCaptionLineStartedAtMs } from '@/lib/voice-caption'
import { readDeclinedInvite, writeDeclinedInvite } from '@/lib/declined-invites'
import { liveRoomsCopy } from '@/i18n/live-rooms-copy'
import { roomMenuVoiceSettingsLabel } from '@/i18n/room-menu-copy'
import { switchKnobTransform } from '@/i18n/text-direction'
import { OpenRoomMenuSection, OpenRoomPeopleStrip, useOpenRoomInfo } from './OpenRoomExtras'
import { formatRoomCode } from '@/lib/room-code'
import { buildHashRushChatEntries } from './hash-rush-room-chat'
import {
  resolveLivePhoneDemoFeedbackCopy,
  type LivePhoneDemoFeedbackCategory,
} from './live-phone-demo.feedback-copy'
import { LivePhoneDemoFeedbackMessageText } from './live-phone-demo.feedback-links'
import {
  LIVE_DEMO_LANGUAGE_BUTTON_DATA_QA,
  LIVE_DEMO_LANGUAGE_CHEVRON_DATA_QA,
  LIVE_DEMO_LANGUAGE_TRIGGER_ARIA_HASPOPUP,
  LIVE_DEMO_LANGUAGE_TRIGGER_CLASSNAME,
  LIVE_DEMO_MENU_OVERLAY_CLASSNAME,
  LIVE_DEMO_MENU_SCROLL_CONTAINER_CLASSNAME,
  resolveLiveDemoMenuPanelClassName,
  resolveLiveDemoMenuTriggerClassName,
} from './live-phone-demo.chrome-contract'
import { COPY_SUCCESS_EVENT } from './live-phone-demo.copy'
import { CONVERSATION_TOAST_EVENT } from './conversation-image-save'
import { resolveLivePhoneDemoCopyActionCopy } from './live-phone-demo.copy-actions'
import { resolveLivePhoneDemoConversationDeleteCopy } from './live-phone-demo.delete-copy'
import { formatLivePhoneDemoLeaveNoticeText, resolveLivePhoneDemoConversationLeaveCopy } from './live-phone-demo.leave-copy'
import { formatLivePhoneDemoInviteNoticeText, splitLivePhoneDemoInviteNoticeParts } from './live-phone-demo.invite-copy'
import { resolveLivePhoneDemoRoomManagementCopy } from './live-phone-demo.room-management-copy'
import { resolveLivePhoneDemoTtsActionCopy } from './live-phone-demo.tts-actions'
import {
  formatLivePhoneDemoMessageCount,
  formatLivePhoneDemoUsageDuration,
} from './live-phone-demo.usage-format'
import { resolveAnimatedLiveDemoMessageIds } from './live-phone-demo.message-animation'
import { resolveLivePhoneDemoComposerCopy } from '@/i18n/live-phone-demo-composer-copy'
import { resolveSttReconnectCopy } from '@/i18n/stt-reconnect-copy'
import { registerNativeBackHandler } from '@/lib/native-back-handler'
import { composerEnterAction, isTouchInput } from '@/components/comments/comment-state'
import {
  NATIVE_PIP_WEB_EVENT,
  NATIVE_PIP_WEB_STATE_KEY,
  parseNativePipEvent,
  postNativePipCommand,
  supportsNativePipNamespace,
  type NativePipState,
} from '@/lib/native-pip'
import { readNativeQaBridgeAuthority, shouldExposeNativeQaBridge } from '@/lib/native-qa-bridge'
import { RESTORE_SCROLL_EVENT } from '@/lib/webview-state-restore'
import {
  buildNativeRemountRestoreUrl,
  rememberNativeRemountRestoreConversation,
} from '@/lib/native-remount-restore'
import {
  resolveKeyboardViewportInsetPx,
  resolveStableKeyboardViewportInsetPx,
} from './keyboard-viewport-inset'

export { resolveKeyboardViewportInsetPx, resolveStableKeyboardViewportInsetPx }

/** How long after a pointer-activated mic toggle its follow-up click is ignored. */
const MIC_DUPLICATE_CLICK_WINDOW_MS = 5_000
// How long Start keeps its pressed look when no render takes over.
const MIC_PRESS_PENDING_MAX_MS = 2_000
/** About as long as the iOS keyboard takes to slide down. */
const KEYBOARD_CLOSE_EASE_MS = 250
const KEYBOARD_CLOSE_EASE = `${KEYBOARD_CLOSE_EASE_MS}ms cubic-bezier(0.25, 0.8, 0.3, 1)`
const VOLUME_THRESHOLD = 0.05
// How long a "loaded" older-history page may go without changing the list before its loading state is released.
const OLDER_LOAD_RELEASE_FALLBACK_MS = 1_500
const HEADER_LANGUAGE_FLAG_LIMIT = 3
const ACTION_PANEL_KEYBOARD_RETURN_HOLD_MS = 900
// How much the page must shrink before Android's resize counts as the keyboard
// having come up (adjustResize: the WebView itself gets shorter).
const ACTION_PANEL_KEYBOARD_RESIZE_MIN_PX = 120
const ACCOUNT_PREFERENCES_API_PATH = buildClientApiPath('/account/preferences')
const FEEDBACK_API_PATH = buildClientApiPath('/feedback')
const FEEDBACK_INSTAGRAM_CONTACT_URL = 'https://www.instagram.com/mingle.labs/'
const TTS_API_PATH = buildClientApiPath('/tts/inworld')
const ACCOUNT_PREFERENCES_SYNC_DEBOUNCE_MS = 1500
const CONVERSATION_STATS_REPORT_INTERVAL_MS = 5_000
const FEEDBACK_MIN_MESSAGE_LENGTH = 5
const LS_KEY_FEEDBACK_DRAFT = 'mingle_live_phone_demo_feedback_draft_v1'
const DEBUG_WEBVIEW_REMOUNT_MENU_LABEL = 'Remount WebView'
const SILENT_WAV_DATA_URI = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='
// Boost factor applied to TTS playback while STT is active.
// iOS .playAndRecord reduces speaker output; this compensates in software.
const TTS_STT_GAIN = 1.0
const NATIVE_TTS_EVENT = 'mingle:native-tts'
const SCROLL_TO_BOTTOM_BUTTON_BOTTOM_PX = 24
const SCROLL_TO_BOTTOM_BUTTON_SIZE_PX = 48
const SCROLL_UI_HIDE_DELAY_MS = 1000
const USER_SCROLL_INTENT_WINDOW_MS = 2000
const LIVE_CHAT_BUBBLE_TEXT_LINE_HEIGHT = 1.25
const NATIVE_INSET_QUERY_MAX_PX = 240
const SILENCE_SLIDER_UPGRADE_TOAST_COOLDOWN_MS = 5000
const MENU_HISTORY_STATE_KEY = '__mingle_live_phone_demo_menu_depth'
const MENU_HISTORY_SCREEN_STATE_KEY = '__mingle_live_phone_demo_menu_screen'
const MENU_IOS_HISTORY_SETTLE_WINDOW_MS = 300
const WEB_CANVAS_BASE_WIDTH_PX = 400
const NATIVE_AD_BANNER_DEFAULT_HEIGHT_PX = 50
const COMPOSER_TEXTAREA_MIN_HEIGHT_PX = 36
const NATIVE_BOTTOM_BAR_CLEARANCE_KEYBOARD_POLL_MS = 250
const COMPOSER_TEXTAREA_MAX_HEIGHT_PX = 104
const COMPOSER_TEXTAREA_LINE_HEIGHT_PX = 22
const COMPOSER_SHELL_MIN_HEIGHT_PX = 37
const VOICE_MODE_TOP_MARGIN_PX = 8
const VOICE_MODE_BOTTOM_MARGIN_PX = 0
const COMPOSER_MODE_TOP_MARGIN_PX = 16
const COMPOSER_MODE_BOTTOM_MARGIN_PX = 0
const VOICE_MODE_STT_BUTTON_WIDTH_PX = 136
const VOICE_MODE_STT_BUTTON_HEIGHT_PX = 45
const VOICE_MODE_STT_ICON_SIZE_PX = 20
const VOICE_MODE_STT_STOP_SIZE_PX = 14
const VOICE_MODE_SIDE_BUTTON_SIZE_PX = 44
// One icon size for every side control (+, photo, speaker/earphone, keyboard) so they line up.
const VOICE_MODE_SIDE_ICON_SIZE_PX = 20
const COMPOSER_MODE_CONTROL_SIZE_PX = 36
/** The viewer's own face in the bottom bar of a 1:1 voice talk's call screen. */
const DUO_CALL_SELF_FACE_PX = 52
const VOICE_MODE_STT_BUTTON_RADIUS_PX = 20
// Intentionally not localized: review requested fixed English CTA labels for the voice-mode STT button.
const VOICE_MODE_START_LABEL = 'Start'
const VOICE_MODE_STOP_LABEL = 'Stop'
const LS_KEY_COMPOSER_DRAFT = 'mingle_live_phone_demo_composer_draft_v1'
const SAFE_AREA_BOTTOM_ENV_MEASURER_ID = '__mingle_live_phone_demo_safe_area_bottom_probe'

// Native PiP rows use the same display-language keys as ChatBubble, so a
// generic zh key and its zh-CN/zh-TW alias render as one row with one flag,
// and the native side only ever receives canonical language codes.
function resolveNativePipTargetLanguages(
  utterance: Utterance,
  resolver: DisplayLanguageResolver,
  hiddenLanguages: readonly string[] = [],
): string[] {
  const targetLanguages: string[] = []
  const seen = new Set<string>(hiddenLanguages.map((language) => resolver.keyOf(language)))
  const candidates = [
    ...(utterance.targetLanguages || []),
    ...Object.keys(utterance.translations || {}),
    ...Object.keys(utterance.translationFinalized || {}),
  ]

  for (const rawLanguage of candidates) {
    const language = rawLanguage.trim()
    const languageKey = resolver.keyOf(language)
    if (
      !language
      || !languageKey
      || seen.has(languageKey)
      || languageKey === resolver.originalKey
    ) {
      continue
    }

    seen.add(languageKey)
    targetLanguages.push(resolver.displayCodeOf(language, languageKey))
  }

  return targetLanguages
}

function resolveNativePipDisplayLanguage(
  utterance: Utterance,
  requestedDisplayLanguage: string | null,
  resolver: DisplayLanguageResolver,
  targetLanguages: readonly string[],
): string {
  const originalDisplayLanguage = resolver.originalLanguage
  const requestedKey = resolver.keyOf(requestedDisplayLanguage || originalDisplayLanguage)
  if (!requestedKey || requestedKey === resolver.originalKey) {
    return originalDisplayLanguage
  }

  return targetLanguages.find((language) => (
    resolver.keyOf(language) === requestedKey
  )) || originalDisplayLanguage
}

function findNativePipTranslationText(
  utterance: Utterance,
  language: string,
  resolver: DisplayLanguageResolver,
): string {
  return findDisplayTranslation(utterance, language, resolver).text.trim()
}

function resolveNativePipTranslations(
  utterance: Utterance,
  targetLanguages: readonly string[],
  resolver: DisplayLanguageResolver,
) {
  return targetLanguages.map((language) => {
    const { text, finalized } = findDisplayTranslation(utterance, language, resolver)
    const trimmedText = text.trim()

    return {
      language,
      text: trimmedText,
      isInterim: !trimmedText || finalized === false,
    }
  })
}

function resolveNativePipMessageText(
  utterance: Utterance,
  displayMode: LivePhoneDemoBubbleDisplayMode,
  resolvedDisplayLanguage: string,
  resolver: DisplayLanguageResolver,
  targetLanguages: readonly string[],
): string {
  const originalText = resolveOriginalDisplayText(utterance).trim()

  if (displayMode === 'collapsed') {
    if (resolvedDisplayLanguage === resolver.originalLanguage) return originalText
    // Keep the live source visible until the selected translation has text.
    // The native renderer uses the original-language badge for this fallback,
    // so an in-progress utterance is never hidden behind a placeholder.
    return findNativePipTranslationText(utterance, resolvedDisplayLanguage, resolver) || originalText
  }

  const lines = [originalText]
  const seenTexts = new Set(lines)
  for (const language of targetLanguages) {
    const text = findNativePipTranslationText(utterance, language, resolver)
    if (!text || seenTexts.has(text)) continue
    seenTexts.add(text)
    lines.push(text)
  }

  return lines.join('\n')
}

export function buildNativePipMessage(
  utterance: Utterance,
  options: {
    displayMode: LivePhoneDemoBubbleDisplayMode
    defaultDisplayLanguage: string | null
    roomLanguageOrder: readonly string[]
    hiddenLanguages?: readonly string[]
    viewerUserId?: string | null
    isInterim: boolean
  },
): NativePipState['messages'][number] {
  const resolver = createDisplayLanguageResolver(utterance, options.roomLanguageOrder)
  const targetLanguages = resolveNativePipTargetLanguages(utterance, resolver, options.hiddenLanguages)
  const displayLanguage = resolveNativePipDisplayLanguage(
    utterance,
    options.defaultDisplayLanguage,
    resolver,
    targetLanguages,
  )

  return {
    id: utterance.id,
    text: resolveNativePipMessageText(
      utterance,
      options.displayMode,
      displayLanguage,
      resolver,
      targetLanguages,
    ),
    // Display-only on the native side (row text), so it carries the
    // variant-script rendering of the original.
    originalText: resolveOriginalDisplayText(utterance).trim(),
    originalLanguage: resolver.originalLanguage,
    displayLanguage,
    translations: resolveNativePipTranslations(utterance, targetLanguages, resolver),
    isOwn: Boolean(
      options.viewerUserId
      && utterance.speakerUserId
      && utterance.speakerUserId === options.viewerUserId,
    ),
    isInterim: options.isInterim,
  }
}

type PersistedFeedbackDraft = {
  category: LivePhoneDemoFeedbackCategory
  message: string
  email: string
  emailEdited: boolean
}

type LivePhoneDemoQaSnapshot = {
  routePathname: string
  documentLanguage: string
  uiLocale: string
  isNativeAppRuntime: boolean
  isStorageHydrated: boolean
  persistedUtteranceCount: number
  menuOpen: boolean
  menuScreen: LivePhoneDemoMenuScreen
  menuButtonLabel: string
  displayedAdBannerPosition: LivePhoneDemoAdBannerPosition | null
  nativeBannerLayoutPosition: 'top' | 'bottom' | null
  effectiveNativeTopInsetPx: number
  effectiveNativeBottomContentInsetPx: number
  effectiveNativeBottomBannerInsetPx: number
  nativeBottomBarClearancePx: number
  nativeChatTopSpacerPx: number
  nativeChatBottomSpacerPx: number
  headerHeightPx: number
  bottomBarHeightPx: number
  chatPaddingTopPx: number
  chatPaddingBottomPx: number
  chatClientHeight: number
  chatScrollHeight: number
  chatScrollTop: number
  isAtBottom: boolean
  showScrollToBottom: boolean
  isComposerOpen: boolean
  composerTextareaHeightPx: number
  utteranceCount: number
  micVisualState: 'idle' | 'connecting' | 'running' | 'error'
  conversationId: string | null
  sessionKey: string
}

type LivePhoneDemoQaUtterance = {
  id: string
  originalText: string
  originalLang: string
  translations: Record<string, string>
  translationFinalized: Record<string, boolean>
  translationStatus: 'pending' | 'retrying' | 'unbilled' | null
  createdAtMs: number | null
}

type LivePhoneDemoQaAudioInjectionOptions = {
  fixtureId?: string
  url?: string
  base64?: string
  leadingSilenceMs?: number
  trailingSilenceMs?: number
}

const SCROLL_PERFORMANCE_CHAT_UTTERANCE_COUNT = 500
const SCROLL_PERFORMANCE_CHAT_STARTED_AT_MS = Date.UTC(2026, 0, 15, 9, 0, 0)
const SCROLL_PERFORMANCE_CHAT_TURN_INTERVAL_MS = 45_000
const SCROLL_PERFORMANCE_CHAT_SPEAKERS = ['qa-alex', 'qa-mina', 'qa-sam', 'qa-ji'] as const
const SCROLL_PERFORMANCE_CHAT_ORIGINAL_TEXTS = [
  'We are checking the train platform and the meeting point before everyone arrives.',
  'The hallway is busy, so I will repeat the room number and wait near the sign.',
  'Please confirm whether the next update should be short or include the full context.',
  'I heard the schedule changed, and I want to make sure the group has the same details.',
  'The first option is faster, but the second option gives people more time to prepare.',
  'Can you summarize the last decision and tell me what action is still open?',
  'I will stay on this call while the rest of the team joins from the lobby.',
  'The connection is clear now, so we can continue with the translation demo.',
] as const
const SCROLL_PERFORMANCE_CHAT_TRANSLATION_TEXTS = [
  'QA Korean translation for the platform and meeting point check.',
  'QA Korean translation for the busy hallway and room number update.',
  'QA Korean translation for choosing a short or detailed update.',
  'QA Korean translation for the schedule change confirmation.',
  'QA Korean translation for comparing the faster and slower options.',
  'QA Korean translation for summarizing the decision and open action.',
  'QA Korean translation for waiting while the team joins.',
  'QA Korean translation for continuing the clear connection demo.',
] as const

const CHAT_SCROLL_SURFACE_STYLE: CSSProperties = {
  contain: 'layout paint style',
  isolation: 'isolate',
}

const CHAT_MESSAGE_ROW_STYLE: CSSProperties = {
  contain: 'layout style',
  isolation: 'isolate',
}

const NO_HASH_RUSH_CHAT_ENTRIES: readonly HashRushChatEntry[] = []

function buildQaSeededUtterances(count: number): Utterance[] {
  const safeCount = Number.isFinite(count) ? Math.max(1, Math.floor(count)) : 48
  const startedAtMs = Date.now() - 60_000

  return Array.from({ length: safeCount }, (_, index) => {
    const createdAtMs = startedAtMs + (index * 1000)
    return {
      id: `u-${createdAtMs}-${index}`,
      speaker: 'qa',
      originalText: `Seeded QA utterance ${index + 1}`,
      originalLang: 'en',
      targetLanguages: ['ko'],
      translations: {
        ko: `자동화 QA 번역 ${index + 1}`,
      },
      translationFinalized: {
        ko: true,
      },
      createdAtMs,
    }
  })
}

function buildQaScrollPerformanceUtterances(): Utterance[] {
  return Array.from({ length: SCROLL_PERFORMANCE_CHAT_UTTERANCE_COUNT }, (_, index) => {
    const turnNumber = index + 1
    const textIndex = index % SCROLL_PERFORMANCE_CHAT_ORIGINAL_TEXTS.length
    const speakerIndex = index % SCROLL_PERFORMANCE_CHAT_SPEAKERS.length
    const createdAtMs = SCROLL_PERFORMANCE_CHAT_STARTED_AT_MS + (index * SCROLL_PERFORMANCE_CHAT_TURN_INTERVAL_MS)

    return {
      id: `scroll-perf-${String(turnNumber).padStart(3, '0')}`,
      speaker: SCROLL_PERFORMANCE_CHAT_SPEAKERS[speakerIndex],
      speakerUserId: speakerIndex % 2 === 1 ? `scroll-performance-speaker-${speakerIndex + 1}` : null,
      originalText: `${SCROLL_PERFORMANCE_CHAT_ORIGINAL_TEXTS[textIndex]} Turn ${turnNumber}.`,
      originalLang: 'en',
      targetLanguages: ['ko'],
      translations: {
        ko: `${SCROLL_PERFORMANCE_CHAT_TRANSLATION_TEXTS[textIndex]} Turn ${turnNumber}.`,
      },
      translationFinalized: {
        ko: true,
      },
      createdAtMs,
    }
  })
}

declare global {
  interface Window {
    __MINGLE_QA__?: {
      getLiveDemoSnapshot: () => LivePhoneDemoQaSnapshot
      seedPersistedHistory: (count?: number) => number
      seedScrollPerformanceHistory: () => number
      resetPersistedHistory: () => void
      resetUiState: () => void
      getLiveDemoChatScrollHandlerMeasurement: () => LivePhoneDemoScrollHandlerMeasurementSnapshot | null
      resetLiveDemoChatScrollHandlerMeasurement: () => boolean
      setMenuOpen: (nextOpen: boolean) => void
      setAdBannerPosition: (nextPosition: LivePhoneDemoAdBannerPosition) => void
      setComposerOpen: (nextOpen: boolean) => void
      remountWebView: () => boolean
      setNativeSttStatusForQa: (status: string) => boolean
      getRecentUtterances: (limit?: number) => LivePhoneDemoQaUtterance[]
      qaInjectAudio: (options: LivePhoneDemoQaAudioInjectionOptions) => boolean
      qaClearAudioInjection: () => boolean
      getQaAudioInjectionEvents: () => unknown[]
    }
    __MINGLE_QA_AUDIO_INJECTION_EVENTS__?: unknown[]
  }
}

type FeedbackSubmitErrorCode =
  | 'message_too_short'
  | 'invalid_contact_email'
  | 'invalid_category'
  | 'invalid_json'

const TEXT_SIZE_CLASS_BY_LEVEL: Record<number, string> = {
  1: 'text-sm',
  2: 'text-[15px]',
  3: 'text-base',
  4: 'text-[18px]',
  5: 'text-[20px]',
}
const TEXT_SIZE_LEVEL_OPTIONS = [1, 2, 3, 4, 5] as const

function TranslationModelBadgeChip({ badge }: { badge: TranslationModelBadge }) {
  const badgeClassName = badge === 'Best'
    ? 'border border-amber-200/80 bg-gradient-to-r from-amber-100 via-amber-50 to-orange-50 text-amber-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]'
    : 'border border-gray-200/90 bg-gray-100/95 text-gray-600'

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2 py-1 text-[0.66rem] font-semibold leading-none tracking-[0.01em] ${badgeClassName}`}
    >
      {badge}
    </span>
  )
}

function isNativeApp(): boolean {
  return typeof window !== 'undefined'
    && typeof window.ReactNativeWebView?.postMessage === 'function'
}

function isNativeUiRuntimeSignalPresent(): boolean {
  return typeof window !== 'undefined'
    && (
      isNativeApp()
      || isNativeUiBridgeEnabledFromSearch(window.location.search || '')
    )
}

function isNativeIosAppRuntime(): boolean {
  if (!isNativeApp()) return false

  const apiNamespace = typeof window === 'undefined'
    ? clientApiNamespace
    : readRequestedApiNamespaceFromSearch(window.location.search || '') || clientApiNamespace

  return apiNamespace.startsWith('ios/')
}

// The screen-capture pre-prompt is shown until the user continues past it
// with "Don't show this again" checked; then never again on this device.
const SCREEN_CAPTURE_NOTICE_DISMISSED_KEY = 'mingle.screenCaptureNotice.dismissed'

function readScreenCaptureNoticeDismissed(): boolean {
  try {
    return window.localStorage.getItem(SCREEN_CAPTURE_NOTICE_DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

function writeScreenCaptureNoticeDismissed(): void {
  try {
    window.localStorage.setItem(SCREEN_CAPTURE_NOTICE_DISMISSED_KEY, '1')
  } catch {
    // Storage blocked: the notice shows again next session, which is harmless.
  }
}

function isLikelyIOSPlatform(): boolean {
  if (typeof navigator === 'undefined') {
    return false
  }

  const userAgent = navigator.userAgent || ''
  if (/iPhone|iPad|iPod/i.test(userAgent)) {
    return true
  }

  return /Mac/i.test(userAgent) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1
}

function readBrowserPerformanceNowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now()
}

function readLiveDemoScrollMeasurementStorageValue(): string | null {
  if (typeof window === 'undefined') return null

  try {
    return window.localStorage.getItem(LIVE_DEMO_SCROLL_MEASUREMENT_STORAGE_KEY)
  } catch {
    return null
  }
}

function parseNativeInsetPxFromSearch(search: string, queryKey: string): number {
  try {
    const params = new URLSearchParams(search)
    const raw = (params.get(queryKey) || '').trim()
    if (!raw) return 0
    const parsed = Number(raw)
    if (!Number.isFinite(parsed)) return 0
    return Math.max(0, Math.min(NATIVE_INSET_QUERY_MAX_PX, Math.round(parsed)))
  } catch {
    return 0
  }
}

function subscribeToLocationSearch(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {}

  window.addEventListener('popstate', onStoreChange)
  window.addEventListener('hashchange', onStoreChange)
  return () => {
    window.removeEventListener('popstate', onStoreChange)
    window.removeEventListener('hashchange', onStoreChange)
  }
}

function subscribeToViewportWidth(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {}

  window.addEventListener('resize', onStoreChange)
  return () => {
    window.removeEventListener('resize', onStoreChange)
  }
}

function readViewportWidthPx(): number {
  if (typeof window === 'undefined') return WEB_CANVAS_BASE_WIDTH_PX
  const width = Number(window.innerWidth)
  if (!Number.isFinite(width) || width <= 0) return WEB_CANVAS_BASE_WIDTH_PX
  return Math.round(width)
}

function useViewportWidthPx(): number {
  return useSyncExternalStore(
    subscribeToViewportWidth,
    readViewportWidthPx,
    () => WEB_CANVAS_BASE_WIDTH_PX,
  )
}

function resolveEstimatedNativeBannerInsetPx(viewportWidthPx: number): number {
  const canvasScale = viewportWidthPx > 0
    ? Math.min(1, viewportWidthPx / WEB_CANVAS_BASE_WIDTH_PX)
    : 1
  const safeCanvasScale = canvasScale > 0 ? canvasScale : 1
  return Math.max(0, Math.round(NATIVE_AD_BANNER_DEFAULT_HEIGHT_PX / safeCanvasScale))
}

function resolveEffectiveNativeBannerInsetPx(explicitInsetPx: number, estimatedInsetPx: number): number {
  return explicitInsetPx > 0 ? explicitInsetPx : estimatedInsetPx
}

function isLivePhoneDemoFeedbackCategory(value: unknown): value is LivePhoneDemoFeedbackCategory {
  return value === 'feedback' || value === 'suggestion' || value === 'inquiry'
}

export function resolveHydratedComposerOpenState(input: {
  currentIsComposerOpen: boolean
  persistedInputMode: LivePhoneDemoInputMode | null
}): boolean {
  if (input.persistedInputMode === null) {
    return input.currentIsComposerOpen
  }

  return input.persistedInputMode === 'text'
}

export function resolveScrollToBottomButtonBottomPx(input: {
  baseBottomPx: number
  isNativeAppRuntime: boolean
  displayedAdBannerPosition: LivePhoneDemoAdBannerPosition | null
  bottomBannerInsetPx: number
}): number {
  const reservedPx = input.isNativeAppRuntime && input.displayedAdBannerPosition === 'bottom'
    ? Math.max(0, Math.round(input.bottomBannerInsetPx))
    : 0

  return input.baseBottomPx + reservedPx
}

export function resolveNativeBottomBannerOverlayInsetPx(input: {
  isNativeAppRuntime: boolean
  displayedAdBannerPosition: LivePhoneDemoAdBannerPosition | null
  reportedBottomInsetPx: number
  bottomBarClearancePx: number | null
  estimatedBottomBannerInsetPx: number
}): number {
  if (!input.isNativeAppRuntime || input.displayedAdBannerPosition !== 'bottom') return 0

  const reportedBottomInsetPx = Number(input.reportedBottomInsetPx)
  const safeReportedBottomInsetPx = Number.isFinite(reportedBottomInsetPx) && reportedBottomInsetPx > 0
    ? Math.round(reportedBottomInsetPx)
    : 0
  const estimatedBottomBannerInsetPx = Number(input.estimatedBottomBannerInsetPx)
  const safeEstimatedBottomBannerInsetPx = Number.isFinite(estimatedBottomBannerInsetPx) && estimatedBottomBannerInsetPx > 0
    ? Math.round(estimatedBottomBannerInsetPx)
    : 0
  const bottomBarClearancePx = Number(input.bottomBarClearancePx)
  const safeBottomBarClearancePx = Number.isFinite(bottomBarClearancePx) && bottomBarClearancePx > 0
    ? Math.round(bottomBarClearancePx)
    : 0

  const fallbackInsetPx = safeReportedBottomInsetPx > 0 && safeEstimatedBottomBannerInsetPx > 0
    ? Math.min(safeReportedBottomInsetPx, safeEstimatedBottomBannerInsetPx)
    : Math.max(safeReportedBottomInsetPx, safeEstimatedBottomBannerInsetPx)

  if (safeReportedBottomInsetPx <= 0 || safeBottomBarClearancePx <= 0) {
    return fallbackInsetPx
  }

  if (
    safeEstimatedBottomBannerInsetPx > 0
    && safeReportedBottomInsetPx <= safeEstimatedBottomBannerInsetPx + 8
  ) {
    return safeReportedBottomInsetPx
  }

  const derivedOverlayInsetPx = safeReportedBottomInsetPx - safeBottomBarClearancePx
  return derivedOverlayInsetPx > 0 ? derivedOverlayInsetPx : fallbackInsetPx
}

function readSafeAreaInsetBottomPx(): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 0

  let probe = document.getElementById(SAFE_AREA_BOTTOM_ENV_MEASURER_ID) as HTMLDivElement | null
  if (!probe) {
    probe = document.createElement('div')
    probe.id = SAFE_AREA_BOTTOM_ENV_MEASURER_ID
    probe.setAttribute('aria-hidden', 'true')
    probe.style.position = 'fixed'
    probe.style.left = '0'
    probe.style.bottom = '0'
    probe.style.width = '0'
    probe.style.height = '0'
    probe.style.visibility = 'hidden'
    probe.style.pointerEvents = 'none'
    probe.style.paddingBottom = 'env(safe-area-inset-bottom)'
    document.body.appendChild(probe)
  }

  const paddingBottomPx = Number.parseFloat(window.getComputedStyle(probe).paddingBottom || '')
  return Number.isFinite(paddingBottomPx) && paddingBottomPx > 0
    ? Math.round(paddingBottomPx)
    : 0
}

export function resizeComposerTextarea(textarea: HTMLTextAreaElement | null): number {
  if (!textarea) return COMPOSER_TEXTAREA_MIN_HEIGHT_PX

  textarea.style.height = 'auto'
  textarea.style.lineHeight = `${COMPOSER_TEXTAREA_LINE_HEIGHT_PX}px`
  textarea.style.overflowY = 'hidden'
  const nextHeight = Math.max(
    COMPOSER_TEXTAREA_MIN_HEIGHT_PX,
    Math.min(COMPOSER_TEXTAREA_MAX_HEIGHT_PX, textarea.scrollHeight),
  )
  textarea.style.height = `${nextHeight}px`
  textarea.style.overflowY = nextHeight >= COMPOSER_TEXTAREA_MAX_HEIGHT_PX ? 'auto' : 'hidden'
  return nextHeight
}

export function resolveComposerDraftStorageKey(
  conversationId?: string,
  storageNamespace?: string,
): string {
  const namespace = (conversationId || storageNamespace || '').trim()
  return buildStorageKey(LS_KEY_COMPOSER_DRAFT, namespace || undefined)
}

function readPersistedComposerDraft(storageKey: string): string {
  if (typeof window === 'undefined') return ''

  try {
    const rawValue = window.localStorage.getItem(storageKey)
    return typeof rawValue === 'string' ? rawValue : ''
  } catch {
    return ''
  }
}

function persistComposerDraft(nextDraft: string, storageKey: string): void {
  if (typeof window === 'undefined') return

  try {
    if (nextDraft) {
      window.localStorage.setItem(storageKey, nextDraft)
      return
    }
    window.localStorage.removeItem(storageKey)
  } catch {
    // Ignore local persistence failures.
  }
}

function readPersistedFeedbackDraft(): PersistedFeedbackDraft | null {
  if (typeof window === 'undefined') return null

  try {
    const rawValue = window.localStorage.getItem(LS_KEY_FEEDBACK_DRAFT)
    if (!rawValue) return null

    const parsed = JSON.parse(rawValue) as Partial<PersistedFeedbackDraft> | null
    if (!parsed || typeof parsed !== 'object') return null

    const category = isLivePhoneDemoFeedbackCategory(parsed.category)
      ? parsed.category
      : 'feedback'
    const message = typeof parsed.message === 'string' ? parsed.message : ''
    const email = typeof parsed.email === 'string' ? parsed.email : ''
    const emailEdited = parsed.emailEdited === true

    if (!message && !email && category === 'feedback' && !emailEdited) {
      return null
    }

    return {
      category,
      message,
      email,
      emailEdited,
    }
  } catch {
    return null
  }
}

function persistFeedbackDraft(draft: PersistedFeedbackDraft | null): void {
  if (typeof window === 'undefined') return

  try {
    if (draft) {
      window.localStorage.setItem(LS_KEY_FEEDBACK_DRAFT, JSON.stringify(draft))
      return
    }

    window.localStorage.removeItem(LS_KEY_FEEDBACK_DRAFT)
  } catch {
    // Ignore storage failures so feedback remains usable.
  }
}

function parseFeedbackSubmitErrorCode(value: unknown): FeedbackSubmitErrorCode | null {
  if (value === 'message_too_short') return value
  if (value === 'invalid_contact_email') return value
  if (value === 'invalid_category') return value
  if (value === 'invalid_json') return value
  return null
}

function readNativeInsetPxFromWindow(queryKey: string): number {
  if (typeof window === 'undefined') return 0
  return parseNativeInsetPxFromSearch(window.location.search || '', queryKey)
}

function useNativeInsetPx(queryKey: string): number {
  return useSyncExternalStore(
    subscribeToLocationSearch,
    () => readNativeInsetPxFromWindow(queryKey),
    () => 0,
  )
}

function parseNativeBannerPositionFromSearch(
  search: string,
  queryKey: string,
): LivePhoneDemoAdBannerPosition | null {
  try {
    const params = new URLSearchParams(search)
    return normalizeLivePhoneDemoAdBannerPosition(params.get(queryKey))
  } catch {
    return null
  }
}

function readNativeBannerPositionFromWindow(queryKey: string): LivePhoneDemoAdBannerPosition | null {
  if (typeof window === 'undefined') return null
  return parseNativeBannerPositionFromSearch(window.location.search || '', queryKey)
}

function useNativeBannerPositionFromSearch(queryKey: string): LivePhoneDemoAdBannerPosition | null {
  return useSyncExternalStore(
    subscribeToLocationSearch,
    () => readNativeBannerPositionFromWindow(queryKey),
    () => null,
  )
}

// Speaker mode: this app reads translations aloud without earphones, because
// it removes its own voice from what the microphone hears (app 2.3.2 and up).
function isSpeakerModeClient(): boolean {
  const apiNamespace = typeof window === 'undefined'
    ? clientApiNamespace
    : readRequestedApiNamespaceFromSearch(window.location.search || '') || clientApiNamespace
  return namespaceSupportsSpeakerMode(apiNamespace)
}

// Speaker mode needs no earphone detection: it reads aloud and the
// microphone path removes that sound. So any shell that has speaker mode
// shows the button, also Android below 13, which cannot tell where media
// plays and so reports no audio route. Earphone mode (and device-audio
// capture) still needs a reported route.
function isEarphoneModeControlSupported(route: ReturnType<typeof getNativeAudioRouteSnapshot>): boolean {
  return isNativeAudioRouteSupported(route) || isSpeakerModeClient()
}

// The earphone-mode gate as the stores report it right now (not as of the last
// render), for decisions that must not wait for React.
function isEarphoneAutoReadGateOpenNow(): boolean {
  const route = getNativeAudioRouteSnapshot()
  return resolveEarphoneModeGate({
    supported: isEarphoneModeControlSupported(route),
    enabled: getEarphoneModePreferenceSnapshot(),
    earphonesConnected: route.earphonesConnected,
    earphonesRequired: !isSpeakerModeClient(),
  }).autoReadActive
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}


function resolveDefaultSelectedLanguages(uiLocale?: string): string[] {
  const normalizedUiLocale = (uiLocale || '').trim()
  if (normalizedUiLocale) {
    return deriveDefaultSttLanguagesForLocale(normalizedUiLocale)
  }

  if (typeof window === 'undefined') return [...DEFAULT_STT_LANGUAGES]

  const browserLocale = (
    document.documentElement.lang ||
    window.navigator.languages?.find(Boolean) ||
    window.navigator.language ||
    ''
  ).trim()

  return deriveDefaultSttLanguagesForLocale(browserLocale)
}

function areLanguageSelectionsEqual(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((language, index) => language === right[index])
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function formatScrollDateLabel(createdAtMs: number, locale: string): string {
  const targetDate = new Date(createdAtMs)
  if (Number.isNaN(targetDate.getTime())) return ''
  const now = new Date()
  const dayMs = 24 * 60 * 60 * 1000
  const todayStart = startOfLocalDay(now).getTime()
  const targetStart = startOfLocalDay(targetDate).getTime()
  const dayDelta = Math.round((targetStart - todayStart) / dayMs)

  if (dayDelta === 0 || dayDelta === -1) {
    try {
      return keptRelativeTimeFormat(locale, { numeric: 'auto' }).format(dayDelta, 'day')
    } catch {
      return dayDelta === 0 ? 'today' : 'yesterday'
    }
  }

  const sameYear = targetDate.getFullYear() === now.getFullYear()
  try {
    return keptDateTimeFormat(locale, sameYear
      ? { month: 'numeric', day: 'numeric', weekday: 'short' }
      : { year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short' })
      .format(targetDate)
  } catch {
    return sameYear
      ? `${targetDate.getMonth() + 1}/${targetDate.getDate()}`
      : `${targetDate.getFullYear()}/${targetDate.getMonth() + 1}/${targetDate.getDate()}`
  }
}

// KakaoTalk-style inline date divider: unlike formatScrollDateLabel (which
// says "today"/"yesterday" relative to now, appropriate for a transient
// overlay), this labels a fixed historical day, so it always spells out the
// absolute date — otherwise a divider written days ago would keep reading
// "today" forever.
function formatChatDateDividerLabel(dayStartMs: number, locale: string): string {
  const dayStartDate = new Date(dayStartMs)
  if (Number.isNaN(dayStartDate.getTime())) return ''

  try {
    return keptDateTimeFormat(locale, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'long',
    }).format(dayStartDate)
  } catch {
    return `${dayStartDate.getFullYear()}/${dayStartDate.getMonth() + 1}/${dayStartDate.getDate()}`
  }
}

function readScrollDateLabelAnchors(container: HTMLDivElement): ScrollDateLabelAnchor[] {
  const anchors: ScrollDateLabelAnchor[] = []

  // Query by attribute rather than walking container.children: message rows are
  // wrapped in a spacing/key div (added for leave/invite notices), so the element
  // carrying data-utterance-created-at is no longer a direct child of container.
  for (const child of Array.from(container.querySelectorAll<HTMLElement>('[data-utterance-created-at]'))) {
    const createdAtMs = Number(child.dataset.utteranceCreatedAt || '')
    if (!Number.isFinite(createdAtMs) || createdAtMs <= 0) continue

    const { offsetTop, offsetHeight } = child
    if (!Number.isFinite(offsetTop) || !Number.isFinite(offsetHeight)) continue

    anchors.push({
      utteranceId: child.dataset.utteranceId || undefined,
      createdAtMs,
      offsetTop,
      offsetHeight,
    })
  }

  return anchors
}

function findTopVisibleUtteranceDateLabel(
  anchors: readonly ScrollDateLabelAnchor[],
  scrollTop: number,
  locale: string,
): string {
  const anchor = resolveTopVisibleScrollDateLabelAnchor({
    anchors,
    scrollTop,
  })
  if (!anchor) return ''
  return formatScrollDateLabel(anchor.createdAtMs, locale)
}

function isValidFeedbackEmailAddress(value: string): boolean {
  const normalized = value.trim()
  if (!normalized) return false
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
}

type FeedbackHistoryMessage = {
  id: string
  authorType: 'user' | 'team'
  message: string
  createdAt: string
}

type FeedbackHistoryThread = {
  id: string
  category: LivePhoneDemoFeedbackCategory
  contactEmail: string | null
  createdAt: string
  messages: FeedbackHistoryMessage[]
}

type FeedbackHistoryResponse = {
  threads: FeedbackHistoryThread[]
}

type CustomSpeechSplit = {
  sttSegmentationMode: 'end' | 'fin'
  sonioxEndpointTuningStep?: number
  sonioxManualFinalizeSilenceMs?: number
}

type LivePhoneDemoMenuScreen = 'root' | 'feedback' | 'conversation-management' | 'participants' | 'display-language' | 'invite' | 'speech-length' | 'message-search'
  // Interpreting and voice settings (depth 2); the display language and the
  // sentence length pages open from it (depth 3).
  | 'voice-settings'
  // The room's Hash Rush page (depth 2) and the two pages it opens (depth 3).
  | 'hash-rush' | 'hash-rush-ranking' | 'hash-rush-howto' | 'hash-rush-rooms'
type LivePhoneDemoMenuTransitionMode = 'animate' | 'instant'
type LivePhoneDemoMenuScreenDirection = 'forward' | 'back'

type FeedbackPageTab = 'compose' | 'history'

function formatFeedbackTimestamp(createdAt: string, locale: string): string {
  const date = new Date(createdAt)
  if (Number.isNaN(date.getTime())) return ''

  try {
    return new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(date)
  } catch {
    return date.toLocaleString()
  }
}

type LivePhoneDemoPanelHeaderProps = {
  title: string
  backLabel: string
  onBack: () => void
  className?: string
}


// Live caption lines this app has seen (by id), kept across room screens so a
// line seen once never comes back as new; see voiceTalkCaptionDrafts.
const VOICE_TALK_CAPTION_SEEN = new Map<string, { firstAt: number, text: string, changedAt: number }>()
const voiceTalkCaptionBaseline = { taken: false }

function LivePhoneDemoPanelHeader({
  title,
  backLabel,
  onBack,
  className = '',
}: LivePhoneDemoPanelHeaderProps) {
  return (
    <div
      className={`flex shrink-0 items-center border-b border-gray-200 px-4 ${className}`.trim()}
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        height: 'calc(55px + env(safe-area-inset-top, 0px))',
      }}
    >
      <button
        type="button"
        aria-label={backLabel}
        onClick={onBack}
        className="inline-flex h-[38px] w-10 items-center justify-center text-gray-700 transition hover:text-gray-900 active:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
      >
        <ChevronLeft className="rtl:-scale-x-100" size={22} strokeWidth={2.2} />
      </button>
      <div className="flex-1 text-center text-[1rem] font-semibold text-gray-950">
        {title}
      </div>
      <div className="w-10" aria-hidden="true" />
    </div>
  )
}

function isLivePhoneDemoMenuScreen(value: unknown): value is LivePhoneDemoMenuScreen {
  return value === 'root'
    || value === 'feedback'
    || value === 'conversation-management'
    || value === 'participants'
    || value === 'display-language'
    || value === 'invite'
    || value === 'message-search'
    || value === 'hash-rush'
    || value === 'hash-rush-ranking'
    || value === 'hash-rush-howto'
    || value === 'hash-rush-rooms'
    || value === 'speech-length'
    || value === 'voice-settings'
}

function resolveMenuScreenForDepth(
  depth: number,
  preferredScreen?: LivePhoneDemoMenuScreen,
): LivePhoneDemoMenuScreen {
  if (depth <= 1) return 'root'
  if (depth >= 3) {
    if (preferredScreen === 'hash-rush-ranking' || preferredScreen === 'hash-rush-howto' || preferredScreen === 'hash-rush-rooms') return preferredScreen
    if (preferredScreen === 'hash-rush') return 'hash-rush'
    if (preferredScreen === 'display-language') return 'display-language'
    if (preferredScreen === 'speech-length') return 'speech-length'
    if (preferredScreen === 'invite') return 'invite'
    if (preferredScreen === 'participants') return 'participants'
    return 'conversation-management'
  }
  if (preferredScreen === 'voice-settings') return 'voice-settings'
  if (preferredScreen === 'message-search') return 'message-search'
  // "Invite" on the first screen of the menu opens the picker directly.
  if (preferredScreen === 'invite') return 'invite'
  if (preferredScreen === 'display-language') return 'display-language'
  if (preferredScreen === 'hash-rush' || preferredScreen === 'hash-rush-ranking' || preferredScreen === 'hash-rush-howto' || preferredScreen === 'hash-rush-rooms') return 'hash-rush'
  if (preferredScreen === 'speech-length') return 'speech-length'
  if (preferredScreen === 'conversation-management') return 'conversation-management'
  if (preferredScreen === 'participants') return 'participants'
  return 'feedback'
}

// A route round trip (e.g. returning from the invite screen's add-members
// page) remounts this component fresh on whatever history entry the browser
// already landed on. Reading that up front — the same fields popstate syncs
// from — lets the very first render already show the right menu screen,
// instead of painting closed and correcting a frame later.
function readInitialMenuHistoryDepth(): { depth: number; screen: LivePhoneDemoMenuScreen } {
  if (typeof window === 'undefined') return { depth: 0, screen: 'root' }
  const state = window.history.state
  if (!state || typeof state !== 'object') return { depth: 0, screen: 'root' }
  const rawDepth = (state as Record<string, unknown>)[MENU_HISTORY_STATE_KEY]
  const depth = typeof rawDepth === 'number' ? Math.max(0, Math.min(3, rawDepth)) : 0
  const rawScreen = (state as Record<string, unknown>)[MENU_HISTORY_SCREEN_STATE_KEY]
  return {
    depth,
    screen: resolveMenuScreenForDepth(depth, isLivePhoneDemoMenuScreen(rawScreen) ? rawScreen : undefined),
  }
}

function buildMenuHistoryState(
  depth: number,
  screen: LivePhoneDemoMenuScreen = 'root',
): Record<string, unknown> {
  if (typeof window === 'undefined') {
    return {
      [MENU_HISTORY_STATE_KEY]: depth,
      [MENU_HISTORY_SCREEN_STATE_KEY]: resolveMenuScreenForDepth(depth, screen),
    }
  }

  const currentState = window.history.state
  if (!currentState || typeof currentState !== 'object') {
    return {
      [MENU_HISTORY_STATE_KEY]: depth,
      [MENU_HISTORY_SCREEN_STATE_KEY]: resolveMenuScreenForDepth(depth, screen),
    }
  }

  return {
    ...(currentState as Record<string, unknown>),
    [MENU_HISTORY_STATE_KEY]: depth,
    [MENU_HISTORY_SCREEN_STATE_KEY]: resolveMenuScreenForDepth(depth, screen),
  }
}

function resolveMenuContentTransition(
  transitionMode: LivePhoneDemoMenuTransitionMode,
) {
  return transitionMode === 'animate'
    ? { duration: 0.32, ease: [0.22, 1, 0.36, 1] as const }
    : { duration: 0 }
}

export interface LivePhoneDemoRef {
  startRecording: () => Promise<void>
  stopRecording: (options?: { deferRunningStateChange?: boolean, discardPendingFinalization?: boolean, forceNativeStop?: boolean }) => Promise<void>
  prepareForDeletion: () => void
  isSttSessionRunning: () => boolean
  requestCloseTopmostOverlay: () => boolean
  resetNavigationOverlays: () => Promise<void>
}

export type LatestUtterancePayload = {
  preview: string
  createdAt: string
}

type LivePhoneDemoStartRecordingPreparation = {
  switchedFromLiveConversation: boolean
}

interface LivePhoneDemoProps {
  onLimitReached?: () => void
  enableAutoTTS?: boolean
  uiLocale: string
  // Only needed to embed InviteFriendsScreen as the 'invite' menu screen
  // (see handleInviteFromParticipantsPanel) — everything else in this
  // component uses its own per-label props instead of a full dictionary.
  dictionary: AppDictionary
  usageLimitReachedLabel: string
  usageLimitRetryHintLabel: string
  connectingLabel: string
  connectionFailedLabel: string
  switchLiveRoomToastLabel: string
  muteTtsLabel: string
  unmuteTtsLabel: string
  textSizeLabel: string
  silenceFinalizeLabel: string
  sttSegmentationModeLabel: string
  sttSegmentationModeEndLabel: string
  sttSegmentationModeFinLabel: string
  endpointTuningLabel: string
  endpointTuningShortLabel: string
  endpointTuningLongLabel: string
  translationModelLabel: string
  ttsModelLabel: string
  adBannerPositionLabel: string
  adBannerPositionTopLabel: string
  adBannerPositionBottomLabel: string
  silenceFinalizeLockedMessage: string
  silenceFinalizeLockedButtonLabel: string
  menuLabel: string
  logoutLabel: string
  deleteAccountLabel: string
  deleteAccountConfirmMessage: string
  deleteAccountConfirmLabel: string
  deleteAccountCancelLabel: string
  onLogout: () => void
  onDeleteAccount: () => void
  defaultFeedbackEmail?: string
  isAuthActionPending?: boolean
  showMenuButton?: boolean
  showAccountActions?: boolean
  enableAccountPreferencesSync?: boolean
  headerMode?: 'default' | 'conversation'
  /** Shown in the header's free space (the speak trial's countdown). */
  headerAccessory?: ReactNode
  /**
   * The speak trial before sign-in: the room starts on this sentence length
   * without saving it anywhere (there is no account yet).
   */
  trialSpeechLength?: SpeechLengthLevel
  /** The speak trial's hint card sits over the top of the chat: the first bubble starts below it. */
  trialTopInsetPx?: number
  /** The speak trial before Start: the Start button pulses so nobody just talks at a dead screen. */
  trialHighlightStart?: boolean
  backButtonLabel?: string
  onBack?: () => void
  onConversationDeleted?: () => void
  onConversationTitleChange?: (title: string) => void | Promise<void>
  onConversationRemoveRequested?: () => boolean | void | Promise<boolean | void>
  conversationTitle?: string
  conversationId?: string
  preferredDisplayLanguage?: string | null
  preferredDisplayLanguages?: string[]
  sessionKeyOverride?: string
  storageNamespace?: string
  initialOtherMembers?: ConversationChannelOtherMember[]
  initialSelectedLanguages?: string[]
  // The caller's OWN picks, distinct from initialSelectedLanguages (the room
  // union) once a room has 2+ members. Solo rooms: identical to the above.
  initialOwnSelectedLanguages?: string[]
  // language code -> ids of the members who picked it, for the language
  // picker's per-row avatar attribution. Empty/undefined for solo rooms.
  selectedLanguagesAttribution?: Record<string, string[]>
  initialSpeechLanguages?: string[]
  initialTranslationLanguagesLinked?: boolean
  initialDefaultDisplayLanguage?: string | null
  autoStartOnMount?: boolean
  onAutoStartHandled?: () => void
  // First run on this device (see @/lib/first-run): the room starts a new
  // user on the default sentence length and, right after its first finished
  // bubble, offers the 1-6 length scale.
  speechLengthIntro?: boolean
  onFirstSpeakCompleted?: () => void
  isVisible?: boolean
  enableNativeBannerBridge?: boolean
  onStartRecordingRequested?: () => Promise<LivePhoneDemoStartRecordingPreparation | void> | LivePhoneDemoStartRecordingPreparation | void
  onSttSessionRunningChange?: (isRunning: boolean) => void
  /** True once the session is really listening (connected, Stop shown red), not while it connects. */
  onSttListeningChange?: (isListening: boolean) => void
  onLatestUtteranceChange?: (payload: LatestUtterancePayload, isNewUtterance: boolean) => void
  onLatestUtterancePreviewChange?: (payload: LatestUtterancePayload | null) => void
  onConversationStatsChange?: (payload: {
    usageSec: number
    messageCount: number
  }) => void
  onSelectedLanguagesChange?: (selectedLanguages: string[]) => void | Promise<void>
  onSpeechLanguagesChange?: (speechLanguages: string[]) => void | Promise<void>
  onTranslationLanguagesLinkedChange?: (translationLanguagesLinked: boolean) => void | Promise<void>
  onDefaultDisplayLanguageChange?: (defaultDisplayLanguage: string | null) => void
  onOpenProfile?: (userId: string) => void
  // True when this is a 2-real-member room and a block exists between the
  // viewer and the other member (either direction) — see
  // ConversationChannelSummary.isBlockedCounterpart. KakaoTalk-style: the
  // room itself stays mounted/reachable, but the header title falls back to
  // a generic placeholder, the composer/mic are replaced with a "blocked"
  // message, and tapping the counterpart's avatar opens nothing.
  isBlockedCounterpart?: boolean
  // The room is an open room (public, listed under Explore): it shows who has
  // it open right now, and its menu has share / minimize / leave, host
  // settings, report and the other rooms to move to.
  initialIsPublicRoom?: boolean
  // From the room's summary (the chat list's data): a voice room shows its
  // stage, and the hidden room of a 1:1 voice talk its call screen, however it
  // was opened (the floating call card, a notification, a link), not only from
  // the voice-room tab or once the room menu was opened (seen 2026-12-12: from
  // the call card, a voice room came up as a chat room's voice talk panel).
  initialIsVoiceRoom?: boolean
  initialIsDuoCall?: boolean
  // Royce's room (owner, 2026-12-08): its voice talk is always on, so the room
  // joins it however it was opened (the tab, the chat list, a link).
  alwaysInVoiceTalk?: boolean
  // Move to another room from the open-room menu (a room the viewer is in, or
  // one just joined, whose summary comes along).
  onOpenOtherRoom?: (conversationId: string, joined?: ConversationChannelSummary) => void
  // Unread count captured when the room was opened (before mark-read zeroes
  // it). When > 0, entry anchors on the first unread message instead of the
  // bottom so the viewer resumes where they left off.
  initialUnreadMessageCount?: number
  // See ConversationChannelSummary.isMultiMember — decides whether the
  // room-management menu's row-removal action is "delete" (solo room,
  // deletes for the owner) or "leave" (shared room, removes just the
  // caller's own membership — see leaveConversationChannel).
  isMultiMember?: boolean
}

const TTS_AUDIO_WAIT_TIMEOUT_MS = 3000
const LIVE_UTTERANCE_PREVIEW_DEBOUNCE_MS = 250

// Mirrors ChatBubble's own display-language resolution (same helpers, same
// inputs) so the conversation list's live preview shows the same language
// the room itself is showing — the viewer's own message stays in the
// original text (no translation exists for the sender's own language), and
// the counterpart's message shows the viewer's preferred display language
// once its translation has landed.
export function buildLatestUtterancePayload(
  utterance: Utterance,
  preferredDisplayLanguage: string | null | undefined,
  preferredDisplayLanguages: readonly string[] | undefined,
  defaultDisplayLanguage: string | null | undefined,
  languageOrder: readonly string[],
  hiddenLanguages: readonly string[] = [],
): LatestUtterancePayload | null {
  const resolver = createDisplayLanguageResolver(utterance, languageOrder)
  const originalDisplayLanguage = resolver.originalLanguage
  const targetLanguages = buildTargetLanguagesForUtterance(utterance, languageOrder, resolver, hiddenLanguages)
  const displayLanguage = resolveInitialDisplayLanguage(
    preferredDisplayLanguages?.length
      ? preferredDisplayLanguages
      : (preferredDisplayLanguage ? [preferredDisplayLanguage] : []),
    defaultDisplayLanguage,
    originalDisplayLanguage,
    targetLanguages,
    languageOrder,
    resolver,
  )
  const originalText = resolveOriginalDisplayText(utterance)
  const isOriginalLanguageSelected = resolver.keyOf(displayLanguage) === resolver.originalKey
  const preview = (isOriginalLanguageSelected
    ? originalText
    : findDisplayTranslation(utterance, displayLanguage, resolver).text || originalText
  ).trim()
  if (!preview) return null

  const createdAtMs = typeof utterance.createdAtMs === 'number'
    && Number.isFinite(utterance.createdAtMs)
    ? utterance.createdAtMs
    : Date.now()

  return {
    preview,
    createdAt: new Date(createdAtMs).toISOString(),
  }
}

type TtsQueueItem = {
  playbackKey: string
  utteranceId: string
  // A streaming clip is dispatched as soon as its first audio is in.
  audioBlob: TtsClipAudio | null
  language: string
  kind: 'original' | 'translation'
  // 'auto' items come from earphone mode (the legacy slot handlers below are
  // gated by the fixed-off TTS setting and never add any).
  mode: 'auto' | 'manual'
  // The sentence the clip reads, reported to STT as agent text while it plays.
  text?: string
}

// The clip whose sentence is being reported as agent text, once it starts.
type TtsAgentTextClip = {
  key: string
  playbackKey: string
  text: string
  durationMs: number
}

type BubbleTtsTarget = {
  playbackKey: string
  utteranceId: string
  language: string
  kind: 'original' | 'translation'
}

// The clip the player is handling. `started` flips when audio really starts
// (HTML `playing`, native `tts_started`, or the post on older iOS shells), so
// the bubble can tell "…" (pending) from the animated bars (playing).
type SpeakingTtsItem = BubbleTtsTarget & {
  mode: TtsQueueItem['mode']
  seq: number
  started: boolean
}

type NativeTtsStopReason = 'mute_or_sound_disabled' | 'component_unmount' | 'force_reset' | 'earphone_mode_stopped'

type NativeUiOverlayStateCommand = {
  type: 'native_ui_overlay_state'
  payload?: {
    menuOpen?: boolean
  }
}

type NativeSetAdBannerPositionCommand = {
  type: 'native_set_ad_banner_position'
  payload?: {
    position?: LivePhoneDemoAdBannerPosition | ''
  }
}

type NativeSetBottomBarClearanceCommand = {
  type: 'native_set_bottom_bar_clearance'
  payload?: {
    clearancePx?: number
  }
}

type NativeRemountWebViewCommand = {
  type: 'native_remount_webview'
  payload?: {
    url?: string
  }
}

type NativeQaSetSttStatusCommand = {
  type: 'native_qa_set_stt_status'
  payload?: {
    status?: string
  }
}

type NativeQaAudioInjectionCommand =
  | { type: 'native_qa_inject_audio', payload: LivePhoneDemoQaAudioInjectionOptions }
  | { type: 'native_qa_clear_audio_injection' }

type NativeAppUpdateWindow = Window & {
  __MINGLE_NATIVE_APP_UPDATE_STATUS?: unknown
}

type LivePhoneDemoChatMessageRowProps = {
  utterance: Utterance
  uiLocale: string
  preferredDisplayLanguage?: string | null
  preferredDisplayLanguages?: readonly string[]
  defaultDisplayLanguage?: string | null
  languageOrder: readonly string[]
  hiddenLanguages: readonly string[]
  isDraft: boolean
  onPlayOriginal: (utterance: Utterance) => void
  onPlayTranslation: (utterance: Utterance, language: string, text: string) => void
  bubbleTextClassName: string
  // Only this row's keys; rows with no TTS activity get undefined.
  pendingPlaybackKeys?: readonly string[]
  playingPlaybackKey?: string
  shouldAnimateEntrance: boolean
  viewerUserId?: string | null
  onOpenProfile?: (userId: string) => void
  bubbleDisplayMode: LivePhoneDemoBubbleDisplayMode
  isGroupContinuation: boolean
}

function resolveUtteranceCreatedAtDataAttribute(utterance: Utterance): string {
  return (typeof utterance.createdAtMs === 'number' && Number.isFinite(utterance.createdAtMs))
    ? String(Math.floor(utterance.createdAtMs))
    : ''
}

function LivePhoneDemoChatMessageRow({
  utterance,
  uiLocale,
  preferredDisplayLanguage,
  preferredDisplayLanguages,
  defaultDisplayLanguage,
  languageOrder,
  hiddenLanguages,
  isDraft,
  onPlayOriginal,
  onPlayTranslation,
  bubbleTextClassName,
  pendingPlaybackKeys,
  playingPlaybackKey,
  shouldAnimateEntrance,
  viewerUserId,
  onOpenProfile,
  bubbleDisplayMode,
  isGroupContinuation,
}: LivePhoneDemoChatMessageRowProps) {
  return (
    <div
      data-utterance-id={utterance.id}
      data-utterance-created-at={resolveUtteranceCreatedAtDataAttribute(utterance)}
      style={CHAT_MESSAGE_ROW_STYLE}
    >
      <ChatBubble
        utterance={utterance}
        uiLocale={uiLocale}
        preferredDisplayLanguage={preferredDisplayLanguage}
        preferredDisplayLanguages={preferredDisplayLanguages}
        defaultDisplayLanguage={defaultDisplayLanguage}
        languageOrder={languageOrder}
        hiddenLanguages={hiddenLanguages}
        isDraft={isDraft}
        onPlayOriginal={onPlayOriginal}
        onPlayTranslation={onPlayTranslation}
        bubbleTextClassName={bubbleTextClassName}
        pendingPlaybackKeys={pendingPlaybackKeys}
        playingPlaybackKey={playingPlaybackKey}
        shouldAnimateEntrance={shouldAnimateEntrance}
        viewerUserId={viewerUserId}
        onOpenProfile={onOpenProfile}
        bubbleDisplayMode={bubbleDisplayMode}
        isGroupContinuation={isGroupContinuation}
      />
    </div>
  )
}

const MemoizedLivePhoneDemoChatMessageRow = memo(
  LivePhoneDemoChatMessageRow,
  function areLivePhoneDemoChatMessageRowsEqual(prev, next) {
    if (prev.utterance !== next.utterance) return false
    if (prev.uiLocale !== next.uiLocale) return false
    if (prev.preferredDisplayLanguage !== next.preferredDisplayLanguage) return false
    if (prev.preferredDisplayLanguages !== next.preferredDisplayLanguages) return false
    if (prev.defaultDisplayLanguage !== next.defaultDisplayLanguage) return false
    if (prev.languageOrder !== next.languageOrder) return false
    if (prev.hiddenLanguages !== next.hiddenLanguages) return false
    if (prev.isDraft !== next.isDraft) return false
    if (prev.onPlayOriginal !== next.onPlayOriginal) return false
    if (prev.onPlayTranslation !== next.onPlayTranslation) return false
    if (prev.bubbleTextClassName !== next.bubbleTextClassName) return false
    if (prev.shouldAnimateEntrance !== next.shouldAnimateEntrance) return false
    if (prev.viewerUserId !== next.viewerUserId) return false
    if (prev.onOpenProfile !== next.onOpenProfile) return false
    if (prev.bubbleDisplayMode !== next.bubbleDisplayMode) return false
    if (prev.isGroupContinuation !== next.isGroupContinuation) return false
    if (prev.playingPlaybackKey !== next.playingPlaybackKey) return false
    if (!arePlaybackKeyListsEqual(prev.pendingPlaybackKeys, next.pendingPlaybackKeys)) return false

    return true
  },
)

// Renders a departed member's "{name} left" line in the message timeline —
// KakaoTalk-style: plain centered text, not a bubble, shown only inside the
// room itself (never a toast, push notification, or list-preview text). See
// ConversationLeaveNotice / leaveConversationChannel.
function LivePhoneDemoLeaveNoticeRow({
  notice,
  uiLocale,
  onOpenLeftPerson,
}: {
  notice: ConversationLeaveNotice
  uiLocale: string
  onOpenLeftPerson?: (person: LeftPerson) => void
}) {
  const readerNameOf = useReaderNames(uiLocale)
  const displayName = readerNameOf(notice.userId, notice.name) || (notice.handle ? `@${notice.handle.trim()}` : '')
  if (!displayName) return null
  // Plain-text label ("Mina (운영 계정)"): the name sits inside a sentence.
  const labeledName = labelNameWithAccountBadge(displayName, resolveAccountBadge(notice), uiLocale)
  const line = formatLivePhoneDemoLeaveNoticeText(uiLocale, labeledName)

  return (
    <div
      data-leave-notice-user-id={notice.userId}
      style={CHAT_MESSAGE_ROW_STYLE}
      className="flex justify-center py-1"
    >
      {onOpenLeftPerson ? (
        // Tapping the line opens who left (they are no longer in the people
        // list): their profile, and asking them back in.
        <button
          type="button"
          data-qa="leave-notice-open-person"
          onClick={() => onOpenLeftPerson({ userId: notice.userId, name: labeledName, image: notice.image, country: notice.nationalityCountry, line })}
          className="rounded-full bg-gray-100 px-3 py-1 text-[0.78rem] text-gray-500 transition active:bg-gray-200"
        >
          {line}
        </button>
      ) : (
        <span className="rounded-full bg-gray-100 px-3 py-1 text-[0.78rem] text-gray-500">
          {line}
        </span>
      )}
    </div>
  )
}

const MemoizedLivePhoneDemoLeaveNoticeRow = memo(LivePhoneDemoLeaveNoticeRow)

/** "<name> joined / left the voice talk", in the same small line as "<name> left". */
function VoiceTalkNoticeRow({ notice, isMe, uiLocale, onOpenProfile, onOpenLeftPerson }: {
  notice: VoiceTalkNotice
  isMe: boolean
  uiLocale: string
  onOpenProfile?: (userId: string) => void
  /** A voice room: whoever left its talk left the room, and can be asked back. */
  onOpenLeftPerson?: (person: LeftPerson) => void
}) {
  const copy = voiceTalkCopy(uiLocale)
  const stageCopy = voiceStageCopy(uiLocale)
  const readerNameOf = useReaderNames(uiLocale)
  const name = isMe ? '' : readerNameOf(notice.userId, notice.name)
  if (!isMe && !name) return null
  const text = notice.kind === 'joined'
    ? (isMe ? copy.noticeJoinedMe : copy.noticeJoined(name))
    : notice.kind === 'left'
      ? (isMe ? copy.noticeLeftMe : copy.noticeLeft(name))
      : notice.kind === 'stage_declined' ? stageCopy.inviteDeclined(name) : stageCopy.inviteMissed(name)
  if (!isMe && (onOpenProfile || onOpenLeftPerson)) {
    return (
      <div data-voice-talk-notice={notice.kind} style={CHAT_MESSAGE_ROW_STYLE} className="flex justify-center py-1">
        <button
          type="button"
          onClick={() => {
            if (notice.kind === 'left' && onOpenLeftPerson) onOpenLeftPerson({ userId: notice.userId, name, image: notice.image, country: notice.country, line: text })
            else onOpenProfile?.(notice.userId)
          }}
          className="rounded-full bg-gray-100 px-3 py-1 text-[0.78rem] text-gray-500 transition active:bg-gray-200"
        >
          {text}
        </button>
      </div>
    )
  }
  return (
    <div data-voice-talk-notice={notice.kind} style={CHAT_MESSAGE_ROW_STYLE} className="flex justify-center py-1">
      <span className="rounded-full bg-gray-100 px-3 py-1 text-[0.78rem] text-gray-500">{text}</span>
    </div>
  )
}

const MemoizedVoiceTalkNoticeRow = memo(VoiceTalkNoticeRow)

// Renders "{inviter} invited {invitee}" in the message timeline — same
// KakaoTalk-style plain centered text as LivePhoneDemoLeaveNoticeRow above,
// shown the moment the invite happens (see ConversationInviteNotice /
// inviteMembersToConversationChannel), not deferred to the invitee's first
// message.
function LivePhoneDemoInviteNoticeRow({
  notice,
  uiLocale,
  viewerUserId,
  onOpenProfile,
}: {
  notice: ConversationInviteNotice
  uiLocale: string
  viewerUserId: string | null
  onOpenProfile?: (userId: string) => void
}) {
  const readerNameOf = useReaderNames(uiLocale)
  // The viewer's own name stays as they wrote it.
  const nameOf = (userId: string, name: string | null | undefined) => (userId === viewerUserId ? name?.trim() ?? '' : readerNameOf(userId, name))
  const inviterName = nameOf(notice.invitedByUserId, notice.invitedByName) || (notice.invitedByHandle ? `@${notice.invitedByHandle.trim()}` : '')
  const inviteeName = nameOf(notice.inviteeUserId, notice.inviteeName) || (notice.inviteeHandle ? `@${notice.inviteeHandle.trim()}` : '')
  if (!inviterName || !inviteeName) return null

  return (
    <div
      data-invite-notice-invitee-user-id={notice.inviteeUserId}
      style={CHAT_MESSAGE_ROW_STYLE}
      className="flex justify-center py-1"
    >
      <span className="rounded-full bg-gray-100 px-3 py-1 text-[0.78rem] text-gray-500">
        {onOpenProfile ? (
          // Each name opens that person's profile (two people in one line, so
          // the names are the tap targets, not the whole line).
          splitLivePhoneDemoInviteNoticeParts(
            uiLocale,
            labelNameWithAccountBadge(inviterName, notice.invitedByBadge, uiLocale),
            labelNameWithAccountBadge(inviteeName, notice.inviteeBadge, uiLocale),
          ).map((part, index) => (part.kind === 'text' ? (
            <span key={index}>{part.text}</span>
          ) : (
            <button
              key={index}
              type="button"
              data-qa={`invite-notice-open-${part.kind}-profile`}
              onClick={() => onOpenProfile(part.kind === 'inviter' ? notice.invitedByUserId : notice.inviteeUserId)}
              className="-my-1 py-1 font-semibold text-gray-600 active:text-gray-900"
            >
              {part.text}
            </button>
          )))
        ) : formatLivePhoneDemoInviteNoticeText(
          uiLocale,
          labelNameWithAccountBadge(inviterName, notice.invitedByBadge, uiLocale),
          labelNameWithAccountBadge(inviteeName, notice.inviteeBadge, uiLocale),
        )}
      </span>
    </div>
  )
}

const MemoizedLivePhoneDemoInviteNoticeRow = memo(LivePhoneDemoInviteNoticeRow)

// Renders the KakaoTalk-style date header ("March 15, 2024, Friday") that
// splits the timeline wherever the local calendar day changes — a permanent
// marker baked into the message list, as opposed to the floating date label
// that follows the scroll position (see formatScrollDateLabel above).
function LivePhoneDemoDateDividerRow({
  dayStartMs,
  uiLocale,
}: {
  dayStartMs: number
  uiLocale: string
}) {
  const label = formatChatDateDividerLabel(dayStartMs, uiLocale)
  if (!label) return null

  return (
    <div
      data-date-divider-day={dayStartMs}
      style={CHAT_MESSAGE_ROW_STYLE}
      className="flex justify-center py-2"
    >
      <span className="rounded-full bg-gray-100 px-3 py-1 text-[0.78rem] font-medium text-gray-500">
        {label}
      </span>
    </div>
  )
}

const MemoizedLivePhoneDemoDateDividerRow = memo(LivePhoneDemoDateDividerRow)

function LivePhoneDemoUnreadDividerRow({ uiLocale }: { uiLocale: string }) {
  return (
    <div
      data-unread-divider
      role="separator"
      style={CHAT_MESSAGE_ROW_STYLE}
      className="flex items-center gap-3 px-1 py-2"
    >
      <span className="h-px flex-1 bg-amber-400/70" aria-hidden />
      <span className="shrink-0 text-[0.75rem] font-semibold text-amber-600">
        {unreadDividerLabel(uiLocale)}
      </span>
      <span className="h-px flex-1 bg-amber-400/70" aria-hidden />
    </div>
  )
}

type LivePhoneDemoTimelineItem =
  | { kind: 'message'; timestampMs: number; utterance: Utterance }
  | { kind: 'leave-notice'; timestampMs: number; notice: ConversationLeaveNotice }
  | { kind: 'invite-notice'; timestampMs: number; notice: ConversationInviteNotice }
  | { kind: 'voice-talk-notice'; timestampMs: number; notice: VoiceTalkNotice }
  | { kind: 'date-divider'; timestampMs: number; dayStartMs: number }

function postNativeQaCommand(
  command: NativeRemountWebViewCommand | NativeQaSetSttStatusCommand | NativeQaAudioInjectionCommand,
): boolean {
  if (typeof window === 'undefined') return false
  const bridge = window.ReactNativeWebView
  if (!bridge || typeof bridge.postMessage !== 'function') return false

  try {
    bridge.postMessage(JSON.stringify(command))
    return true
  } catch {
    return false
  }
}

function buildTrackingRequestHeaders(args: {
  sessionKey: string
  trackingUserId: string
  nativeAppUpdate: NativeAppUpdateDetail | null
  extraHeaders?: Record<string, string>
}): Record<string, string> {
  const headers: Record<string, string> = {
    'x-mingle-session-key': args.sessionKey,
    'x-mingle-user-id': args.trackingUserId,
    ...(args.extraHeaders || {}),
  }

  const apiNamespace = typeof window === 'undefined'
    ? clientApiNamespace
    : readRequestedApiNamespaceFromSearch(window.location.search || '') || clientApiNamespace
  const trackingContext = resolveNativeAppTrackingContext({
    detail: args.nativeAppUpdate,
    apiNamespace,
    isNativeAppRuntime: isNativeApp(),
  })

  if (trackingContext.appVersion) {
    headers['x-mingle-app-version'] = trackingContext.appVersion
  }
  if (trackingContext.apiNamespace) {
    headers['x-mingle-api-namespace'] = trackingContext.apiNamespace
  }
  if (trackingContext.clientPlatform) {
    headers['x-mingle-client-platform'] = trackingContext.clientPlatform
  }

  return headers
}

const LivePhoneDemo = forwardRef<LivePhoneDemoRef, LivePhoneDemoProps>(function LivePhoneDemo({
  onLimitReached,
  enableAutoTTS = false,
  uiLocale,
  dictionary,
  usageLimitReachedLabel,
  usageLimitRetryHintLabel,
  connectingLabel,
  connectionFailedLabel,
  switchLiveRoomToastLabel,
  textSizeLabel,
  silenceFinalizeLabel,
  sttSegmentationModeLabel,
  sttSegmentationModeEndLabel,
  sttSegmentationModeFinLabel,
  endpointTuningLabel,
  endpointTuningShortLabel,
  endpointTuningLongLabel,
  translationModelLabel,
  ttsModelLabel,
  // The ad banner position is set on the My tab (components/account/ad-banner-position-setting.tsx).
  silenceFinalizeLockedMessage,
  silenceFinalizeLockedButtonLabel,
  menuLabel,
  // Sign out and account deletion are on the My tab; the room menu no longer offers them.
  deleteAccountLabel,
  deleteAccountConfirmMessage,
  deleteAccountConfirmLabel,
  deleteAccountCancelLabel,
  onDeleteAccount,
  defaultFeedbackEmail = '',
  isAuthActionPending = false,
  showMenuButton = true,
  showAccountActions = true,
  enableAccountPreferencesSync = true,
  headerMode = 'default',
  headerAccessory,
  trialSpeechLength,
  backButtonLabel = 'Back',
  onBack,
  onConversationDeleted,
  onConversationTitleChange,
  onConversationRemoveRequested,
  conversationTitle,
  conversationId,
  preferredDisplayLanguage,
  preferredDisplayLanguages,
  sessionKeyOverride,
  storageNamespace,
  initialOtherMembers,
  initialSelectedLanguages,
  initialOwnSelectedLanguages,
  selectedLanguagesAttribution: initialSelectedLanguagesAttribution,
  initialSpeechLanguages,
  initialTranslationLanguagesLinked,
  initialDefaultDisplayLanguage,
  isVisible = true,
  speechLengthIntro = false,
  onFirstSpeakCompleted,
  enableNativeBannerBridge = true,
  onStartRecordingRequested,
  onSttSessionRunningChange,
  onSttListeningChange,
  trialTopInsetPx,
  trialHighlightStart = false,
  onLatestUtteranceChange,
  onLatestUtterancePreviewChange,
  onConversationStatsChange,
  onSelectedLanguagesChange,
  onSpeechLanguagesChange,
  onDefaultDisplayLanguageChange,
  onOpenProfile,
  isBlockedCounterpart = false,
  initialIsPublicRoom = false,
  initialIsVoiceRoom = false,
  initialIsDuoCall = false,
  alwaysInVoiceTalk = false,
  onOpenOtherRoom,
  initialUnreadMessageCount = 0,
  isMultiMember = false,
}, ref) {
  // Only used to tell "my" bubbles from "theirs" in a room shared by more
  // than one real account — the solo room's own layout never depends on it.
  const { data: session } = useSession()
  const viewerUserId = typeof session?.user?.id === 'string' ? session.user.id : null
  // Group voice talk runs in the native app; the web only draws its panel.
  const [voiceTalkAvailable, setVoiceTalkAvailable] = useState(false)
  useEffect(() => setVoiceTalkAvailable(isVoiceTalkAvailable()), [])
  const [voiceTalkOpenSignal, setVoiceTalkOpenSignal] = useState(0)
  // Height of the voice room's stage (an open room), 0 when there is none.
  const [voiceRoomStageHeightPx, setVoiceRoomStageHeightPx] = useState(0)
  // Watching YouTube together (WatchTogetherPanel): its height, the sheet to
  // put something on, and the room where this phone closed the player.
  const [watchHeightPx, setWatchHeightPx] = useState(0)
  const [watchSheetFor, setWatchSheetFor] = useState<string | null>(null)
  const [watchHiddenFor, setWatchHiddenFor] = useState<string | null>(null)
  const [voiceTalkLeaveSignal, setVoiceTalkLeaveSignal] = useState(0)
  // Listen only: a seat in the call that sends no voice (speech-to-text as the room has it).
  const [voiceTalkListenOnly, setVoiceTalkListenOnly] = useState(false)
  // Interpretation in the call: captions and the interpreted voice of what
  // the others say, for this viewer.
  const [voiceTalkInterpretOn, setVoiceTalkInterpretOn] = useState(false)
  // Translations read aloud while interpreting: off until pressed (owner, 2026-12-24).
  const [voiceTalkListenOn, setVoiceTalkListenOn] = useState(false)
  // The line the call is reading aloud to this phone, for the bubble's playing indicator.
  const [voiceTalkReading, setVoiceTalkReading] = useState<{ lineId: string, lang: string } | null>(null)
  // Turning read-aloud on in a call asks the language, as speaker / earphone mode does.
  const [voiceTalkListenNoticeOpen, setVoiceTalkListenNoticeOpen] = useState(false)
  const [voiceTalkState, setVoiceTalkState] = useState<{ live: boolean, joined: boolean, connected: boolean, callId: string | null, callStartedAtMs: number | null }>(
    { live: false, joined: false, connected: false, callId: null, callStartedAtMs: null },
  )
  // The interpreter's lines while they are being said (or just were), drawn
  // as live bubbles for this viewer while interpretation is on.
  const [voiceTalkCaptionLines, setVoiceTalkCaptionLines] = useState<VoiceTalkCaptionLine[]>([])
  // Live lines age out even when the call sends nothing new (the interpreter
  // may leave mid-line), so the list is looked at again every second.
  const [voiceTalkCaptionClock, setVoiceTalkCaptionClock] = useState(0)
  const voiceTalkCaptionsLive = voiceTalkState.joined && voiceTalkInterpretOn && voiceTalkCaptionLines.length > 0
  useEffect(() => {
    if (!voiceTalkCaptionsLive) return
    const timer = window.setInterval(() => setVoiceTalkCaptionClock(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [voiceTalkCaptionsLive])
  const voiceTalkCaptionDrafts = useMemo<Utterance[]>(() => {
    const seen = VOICE_TALK_CAPTION_SEEN
    const now = Math.max(Date.now(), voiceTalkCaptionClock)
    // The call keeps its recent lines, and they come back whole when the room
    // reopens or interpretation is turned on: a line is live only while its
    // words keep changing in front of this viewer. So every line is noted,
    // even while interpretation is off, and the lines already there the first
    // time this app sees the call count as old (their time is unknown).
    const baseline = !voiceTalkCaptionBaseline.taken && voiceTalkCaptionLines.length > 0
    if (baseline) voiceTalkCaptionBaseline.taken = true
    for (const line of voiceTalkCaptionLines) {
      const id = buildVoiceCaptionClientMessageId(line.id)
      const known = seen.get(id)
      if (!known) seen.set(id, { firstAt: now, text: line.original, changedAt: baseline ? 0 : now })
      else if (known.text !== line.original) seen.set(id, { ...known, text: line.original, changedAt: now })
    }
    if (seen.size > 300) {
      for (const [id, entry] of seen) if (now - entry.changedAt > 60_000) seen.delete(id)
    }
    if (!voiceTalkState.joined || !voiceTalkInterpretOn) return []
    const drafts: Utterance[] = []
    const speakingNow = new Set<string>()
    // Newest first: a person says one line at a time, so only their newest
    // unfinished line is live; an older unfinished one was cut off.
    for (const line of voiceTalkCaptionLines) {
      if (line.isEcho || !line.speaker || !line.original.trim()) continue
      const id = buildVoiceCaptionClientMessageId(line.id)
      const entry = seen.get(id)
      if (!entry) continue
      if (line.isPartial) {
        if (speakingNow.has(line.speaker)) continue
        speakingNow.add(line.speaker)
        // Words that stopped coming: the line was cut off (its saved message never comes).
        if (now - entry.changedAt > 6_000) continue
      } else if (now - entry.changedAt > 15_000) {
        // Finished: its saved message replaces it within a moment, or it was not saved.
        continue
      }
      const startedAtMs = voiceCaptionLineStartedAtMs(line.id)
      const translations = Object.fromEntries(Object.entries(line.translations ?? {})
        .filter(([language, text]) => language !== line.lang && typeof text === 'string' && text.trim()))
      drafts.push({
        id,
        originalText: line.original,
        originalLang: line.lang || 'unknown',
        translations,
        targetLanguages: Object.keys(translations),
        speakerUserId: line.speaker,
        speakerName: line.speakerName,
        createdAtMs: entry.firstAt,
        // Its place among the messages, the same as the saved line's.
        ...(startedAtMs !== null ? { serverCreatedAtMs: startedAtMs } : {}),
        voiceCaption: true,
      })
    }
    return drafts
  }, [voiceTalkCaptionClock, voiceTalkCaptionLines, voiceTalkInterpretOn, voiceTalkState.joined])
  // Who is in the room's live call, for the "started a voice talk" message.
  const [voiceTalkParticipants, setVoiceTalkParticipants] = useState<VoiceTalkParticipantChip[]>([])
  // When this phone began joining a call (kept until it is out of it).
  const [voiceTalkJoinStartedAtMs, setVoiceTalkJoinStartedAtMs] = useState<number | null>(null)
  const handleVoiceTalkAvailability = useCallback((next: { live: boolean, joined: boolean, connected: boolean, callId: string | null, callStartedAtMs: number | null }) => {
    setVoiceTalkState((prev) => (
      prev.live === next.live && prev.joined === next.joined && prev.connected === next.connected && prev.callId === next.callId && prev.callStartedAtMs === next.callStartedAtMs ? prev : next
    ))
    setVoiceTalkJoinStartedAtMs((prev) => (next.joined ? prev ?? Date.now() : null))
  }, [])
  // The native game (src/features/hash-rush): `hashRushGameActive` keeps it
  // alive in this room, also while lowered; `hashRushGameOpen` is it being up.
  const [hashRushGameActive, setHashRushGameActive] = useState(false)
  const [hashRushGameOpen, setHashRushGameOpen] = useState(false)
  // The room's composer up over the native game (its 💬), in a mode of the
  // game's own: 'text' with the keyboard, 'voice' with Start. The input mode
  // the viewer keeps for the room is never written by it.
  const [hashRushGameChatMode, setHashRushGameChatMode] = useState<'text' | 'voice' | null>(null)
  const closeHashRushGame = useCallback(() => {
    setHashRushGameOpen(false)
    setHashRushGameChatMode(null)
  }, [])
  const liveDemoRootRef = useRef<HTMLDivElement | null>(null)
  const viewerImage = typeof session?.user?.image === 'string' ? session.user.image : null
  const accountPreferencesTrackingUserId = useMemo(() => getOrCreateTrackingUserId(), [])
  const initialLanguageSelectorMembers = useMemo<ConversationMemberProfile[]>(() => {
    const otherMemberProfiles = (initialOtherMembers ?? []).map((member) => ({
      userId: member.userId,
      image: member.image,
      imageCropScale: member.imageCropScale,
      imageCropX: member.imageCropX,
      imageCropY: member.imageCropY,
      name: member.name,
    }));
    const viewerProfile = viewerUserId
      ? [{
          userId: viewerUserId,
          image: viewerImage,
          imageCropScale: null,
          imageCropX: null,
          imageCropY: null,
          name: typeof session?.user?.name === 'string' ? session.user.name : null,
        }]
      : []
    return mergeConversationMemberProfiles(otherMemberProfiles, viewerProfile)
  }, [initialOtherMembers, session?.user?.name, viewerImage, viewerUserId])
  // Header label for the room: its other members' strongest account badge
  // (a room with a HashChat-run member reads "운영 계정" next to its title).
  const conversationTitleBadge = useMemo(
    () => resolveRoomAccountBadge(initialOtherMembers),
    [initialOtherMembers],
  )
  // A 1:1 room with another account shows that person's profile above the
  // first message (once the history reaches its start).
  // Everyone in the room, the viewer included, for the header's participants button.
  const participantCount = (initialOtherMembers?.length ?? 0) + 1
  // Any room with another account, 1:1 included (an invitee who has not
  // written yet counts too, through isMultiMember).
  const hasOtherParticipants = isMultiMember || (initialOtherMembers?.length ?? 0) > 0
  const directPeerMember = !isBlockedCounterpart && initialOtherMembers?.length === 1
    ? initialOtherMembers[0]
    : null
  const accountPreferencesCacheIdentity = useMemo<AccountPreferencesCacheIdentity>(() => ({
    apiNamespace: clientApiNamespace,
    userId: viewerUserId,
    trackingUserId: accountPreferencesTrackingUserId,
  }), [accountPreferencesTrackingUserId, viewerUserId])
  const initialCachedAccountPreferencesSnapshot = useMemo(() => readCachedAccountPreferencesSnapshot(
    accountPreferencesCacheIdentity,
    isLegacySonioxSilenceSliderNamespace(clientApiNamespace),
  ), [accountPreferencesCacheIdentity])
  const initialCachedAccountPreferences = initialCachedAccountPreferencesSnapshot?.preferences ?? null
  const fallbackLanguages = useMemo(() => resolveDefaultSelectedLanguages(uiLocale), [uiLocale])
  const composerCopy = useMemo(() => resolveLivePhoneDemoComposerCopy(uiLocale), [uiLocale])
  const blockedComposerMessageLabel = composerCopy.blockedComposerMessage
  // Blocking hides the counterpart's PHOTO and stops messaging — their name
  // stays visible, and tapping my own avatar should keep opening my own
  // profile.
  // Whoever's "<name> left" line was tapped (LeftPersonDialog).
  const [leftPerson, setLeftPerson] = useState<LeftPerson | null>(null)
  const closeLeftPerson = useCallback(() => setLeftPerson(null), [])
  const handleOpenProfileForBubble = useCallback((userId: string) => {
    if (isBlockedCounterpart && userId !== viewerUserId) return
    onOpenProfile?.(userId)
  }, [isBlockedCounterpart, viewerUserId, onOpenProfile])
  const conversationSelectedLanguages = useMemo(
    () => sanitizeSttLanguageUnion(initialSelectedLanguages, fallbackLanguages),
    [fallbackLanguages, initialSelectedLanguages],
  )
  const conversationSpeechLanguages = useMemo(
    () => sanitizeSttLanguageSelection(
      initialSpeechLanguages,
      conversationSelectedLanguages.slice(0, MAX_STT_LANGUAGE_SELECTION),
    ),
    [conversationSelectedLanguages, initialSpeechLanguages],
  )
  // Falls back to the union only when the server hasn't sent an own-list
  // (e.g. an older solo-room response). An explicit empty list remains empty
  // for a newly materialized invitee who has not picked a language yet.
  const conversationOwnSelectedLanguages = useMemo(
    () => resolveLanguageSelectorOwnSelectedLanguages(
      conversationSelectedLanguages,
      initialOwnSelectedLanguages,
    ),
    [conversationSelectedLanguages, initialOwnSelectedLanguages],
  )
  const conversationTranslationLanguagesLinked = initialTranslationLanguagesLinked !== false
  const normalizedPreferredDisplayLanguages = useMemo(
    () => sanitizeSttLanguageSelection(
      preferredDisplayLanguages,
      preferredDisplayLanguage ? [preferredDisplayLanguage] : [],
    ),
    [preferredDisplayLanguage, preferredDisplayLanguages],
  )
  const [defaultDisplayLanguage, setDefaultDisplayLanguage] = useState<string | null>(
    initialDefaultDisplayLanguage?.trim() || null,
  )
  useEffect(() => {
    setDefaultDisplayLanguage(initialDefaultDisplayLanguage?.trim() || null)
  }, [conversationId, initialDefaultDisplayLanguage])
  const nativeAppUpdateCopy = useMemo(() => resolveNativeAppUpdateCopy(uiLocale), [uiLocale])
  const composerDraftStorageKey = useMemo(
    () => resolveComposerDraftStorageKey(conversationId, storageNamespace),
    [conversationId, storageNamespace],
  )
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>(
    conversationId ? conversationSelectedLanguages : fallbackLanguages,
  )
  // The caller's own picks — see initialOwnSelectedLanguages above. Drives
  // the language picker's add/remove decision and what gets PATCHed; the
  // union (selectedLanguages) drives what's shown as checked and what's sent
  // as translation targets.
  const [ownSelectedLanguages, setOwnSelectedLanguages] = useState<string[]>(
    conversationId ? conversationOwnSelectedLanguages : fallbackLanguages,
  )
  const ownSelectedLanguagesRef = useRef<string[]>(ownSelectedLanguages)
  const [selectedLanguagesAttribution, setSelectedLanguagesAttribution] = useState<Record<string, string[]>>(
    initialSelectedLanguagesAttribution ?? {},
  )
  const selectedLanguagesAttributionRef = useRef(selectedLanguagesAttribution)
  const [speechLanguages, setSpeechLanguages] = useState<string[]>(
    conversationId ? conversationSpeechLanguages : fallbackLanguages,
  )
  const [translationLanguagesLinked, setTranslationLanguagesLinked] = useState(
    conversationId ? conversationTranslationLanguagesLinked : true,
  )
  const resolveConversationSessionKey = useCallback(
    () => getOrCreateSessionKey(storageNamespace, sessionKeyOverride),
    [sessionKeyOverride, storageNamespace],
  )
  const feedbackCopy = useMemo(() => resolveLivePhoneDemoFeedbackCopy(uiLocale), [uiLocale])
  const deleteConversationCopy = useMemo(() => resolveLivePhoneDemoConversationDeleteCopy(uiLocale), [uiLocale])
  const leaveConversationCopy = useMemo(() => resolveLivePhoneDemoConversationLeaveCopy(uiLocale), [uiLocale])
  const roomManagementCopy = useMemo(() => resolveLivePhoneDemoRoomManagementCopy(uiLocale), [uiLocale])
  const conversationExportCopy = useMemo(() => resolveConversationExportCopy(uiLocale), [uiLocale])
  const defaultDisplayLanguageCopy = useMemo(() => {
    return {
      menuItemLabel: roomManagementCopy.defaultDisplayLanguageMenuItemLabel,
      pageTitle: roomManagementCopy.defaultDisplayLanguagePageTitle,
    }
  }, [roomManagementCopy])
  const participantsCopy = useMemo(() => {
    return {
      menuItemLabel: roomManagementCopy.participantsMenuItemLabel,
      pageTitle: roomManagementCopy.participantsPageTitle,
      selfLabel: roomManagementCopy.participantsSelfLabel,
      loadingLabel: roomManagementCopy.participantsLoadingLabel,
      errorLabel: roomManagementCopy.participantsErrorLabel,
      retryLabel: roomManagementCopy.participantsRetryLabel,
      inviteButtonLabel: roomManagementCopy.participantsInviteButtonLabel,
    }
  }, [roomManagementCopy])
  const voiceSettingsLabel = useMemo(() => roomMenuVoiceSettingsLabel(uiLocale), [uiLocale])
  const accountPreferencesApiPath = ACCOUNT_PREFERENCES_API_PATH
  const copyActionCopy = useMemo(() => resolveLivePhoneDemoCopyActionCopy(uiLocale), [uiLocale])
  const ttsActionCopy = useMemo(() => resolveLivePhoneDemoTtsActionCopy(uiLocale), [uiLocale])
  const bubbleDisplayCopy = useMemo(() => resolveLivePhoneDemoBubbleDisplayCopy(uiLocale), [uiLocale])
  const {
    isOpen: langSelectorOpen,
    open: openLanguageSelector,
    close: closeLanguageSelector,
  } = useLanguageSelectorNavigation({ conversationId, isVisible })
  const [menuOpen, setMenuOpen] = useState(() => readInitialMenuHistoryDepth().depth > 0)
  const [menuScreen, setMenuScreen] = useState<LivePhoneDemoMenuScreen>(() => readInitialMenuHistoryDepth().screen)
  const [menuScreenDirection, setMenuScreenDirection] = useState<LivePhoneDemoMenuScreenDirection>('forward')
  // Display-language is a second-level surface opened directly from the room
  // menu. The conversation-management page remains an independent surface.
  const menuContentScreen: LivePhoneDemoMenuScreen = menuScreen
  const [textSizeMenuOpen, setTextSizeMenuOpen] = useState(false)
  const [translationModelMenuOpen, setTranslationModelMenuOpen] = useState(false)
  const [ttsModelMenuOpen, setTtsModelMenuOpen] = useState(false)
  const [bubbleDisplayModeMenuOpen, setBubbleDisplayModeMenuOpen] = useState(false)
  const [textSizeLevel, setTextSizeLevel] = useState<number>(
    initialCachedAccountPreferences?.textSizeLevel ?? DEFAULT_TEXT_SIZE_LEVEL,
  )
  const [sonioxManualFinalizeSilenceMs, setSonioxManualFinalizeSilenceMs] = useState<number>(
    initialCachedAccountPreferences?.sonioxManualFinalizeSilenceMs ?? DEFAULT_SONIOX_SILENCE_MS,
  )
  const [sttSegmentationMode, setSttSegmentationMode] = useState<SttSegmentationMode | null>(
    initialCachedAccountPreferences?.sttSegmentationMode ?? DEFAULT_STT_SEGMENTATION_PREFERENCE,
  )
  const [sonioxEndpointMaxDelayMs, setSonioxEndpointMaxDelayMs] = useState<number>(
    initialCachedAccountPreferences?.sonioxEndpointMaxDelayMs ?? DEFAULT_SONIOX_ENDPOINT_MAX_DELAY_MS,
  )
  const [sonioxEndpointTuningStep, setSonioxEndpointTuningStep] = useState<number>(
    initialCachedAccountPreferences?.sonioxEndpointTuningStep ?? DEFAULT_SONIOX_ENDPOINT_TUNING_STEP,
  )
  const [translationModel, setTranslationModel] = useState<UserSelectableTranslationModel>(
    initialCachedAccountPreferences?.translationModel ?? DEFAULT_SELECTABLE_TRANSLATION_MODEL,
  )
  // null = never picked; the settings row shows the effective default instead.
  const [ttsModel, setTtsModel] = useState<UserSelectableTtsModel | null>(
    initialCachedAccountPreferences?.ttsModel ?? null,
  )
  const [bubbleDisplayMode, setBubbleDisplayMode] = useState<LivePhoneDemoBubbleDisplayMode>(
    initialCachedAccountPreferences?.bubbleDisplayMode ?? DEFAULT_BUBBLE_DISPLAY_MODE,
  )
  const [adBannerPosition, setAdBannerPosition] = useState<LivePhoneDemoAdBannerPosition | null>(
    initialCachedAccountPreferences?.adBannerPosition ?? null,
  )
  const [sessionAdBannerPositionOverride, setSessionAdBannerPositionOverride] = useState<LivePhoneDemoAdBannerPosition | null>(null)
  const [isSilenceFinalizeSliderLocked, setIsSilenceFinalizeSliderLocked] = useState(false)
  const [deleteAccountDialogOpen, setDeleteAccountDialogOpen] = useState(false)
  const [deleteConversationDialogOpen, setDeleteConversationDialogOpen] = useState(false)
  const [isDeletingConversation, setIsDeletingConversation] = useState(false)
  const [renameConversationDialogOpen, setRenameConversationDialogOpen] = useState(false)
  const [renameConversationValue, setRenameConversationValue] = useState(conversationTitle ?? '')
  const [isRenamingConversation, setIsRenamingConversation] = useState(false)
  const [displayConversationTitle, setDisplayConversationTitle] = useState(conversationTitle ?? '')
  // The title as this viewer reads the names in it; renaming starts from the real one.
  const readerNameOf = useReaderNames(uiLocale)
  const shownConversationTitle = useMemo(
    () => readerRoomTitle(displayConversationTitle, initialOtherMembers, readerNameOf),
    [displayConversationTitle, initialOtherMembers, readerNameOf],
  )
  const [shareUrl, setShareUrl] = useState<string | null>(null)
  // Pasted under the room link, so a friend who installs first can still type it in.
  const ownInviteCode = useOwnInviteCode(Boolean(shareUrl))
  const [shareEnabled, setShareEnabled] = useState(false)
  // Public: listed with its name in the search tab and joinable by anyone.
  const [isPublicRoom, setIsPublicRoom] = useState(initialIsPublicRoom)
  // A voice room (owner, 2026-11-25): an open room of the voice-room kind. Known
  // from the room's summary or its own record, or at once when it was opened
  // from the voice-room tab.
  const [voiceRoomId, setVoiceRoomId] = useState<string | null>(initialIsVoiceRoom && conversationId ? conversationId : null)
  useEffect(() => {
    if (initialIsVoiceRoom && conversationId) setVoiceRoomId(conversationId)
  }, [conversationId, initialIsVoiceRoom])
  const isVoiceRoom = !!conversationId && voiceRoomId === conversationId
  // The hidden room of a 1:1 voice talk from a post (owner, 2026-11-25;
  // src/server/post-calls.ts): this screen is then the call screen. Known from
  // the room's own record, or at once when the call was just asked for or answered.
  const [duoCallRoomId, setDuoCallRoomId] = useState<string | null>(initialIsDuoCall && conversationId ? conversationId : null)
  const isDuoCall = !!conversationId && duoCallRoomId === conversationId
  useEffect(() => {
    if (!conversationId) return
    // takePostCallEntry uses the mark up either way.
    if (takePostCallEntry(conversationId) || initialIsDuoCall) setDuoCallRoomId(conversationId)
  }, [conversationId, initialIsDuoCall])
  // The viewer is speaking into that call (their face in the bottom bar ripples).
  const [duoSelfSpeaking, setDuoSelfSpeaking] = useState(false)
  const [isTogglingPublic, setIsTogglingPublic] = useState(false)
  // The number people type in Search to find this room.
  const [roomCode, setRoomCode] = useState<number | null>(null)
  // Private-room join requests waiting for a member (room management screen).
  const [joinRequests, setJoinRequests] = useState<Array<{ id: string, userId: string, name: string | null, image: string | null }>>([])
  const [decidingJoinRequestId, setDecidingJoinRequestId] = useState<string | null>(null)
  const [isTogglingSharing, setIsTogglingSharing] = useState(false)
  const [isRefreshingShareLink, setIsRefreshingShareLink] = useState(false)
  const [feedbackTab, setFeedbackTab] = useState<FeedbackPageTab>('compose')
  const [feedbackCategory, setFeedbackCategory] = useState<LivePhoneDemoFeedbackCategory>('feedback')
  const [feedbackMessage, setFeedbackMessage] = useState('')
  const [feedbackEmail, setFeedbackEmail] = useState(defaultFeedbackEmail)
  const [feedbackEmailEdited, setFeedbackEmailEdited] = useState(false)
  const [feedbackSubmitError, setFeedbackSubmitError] = useState<string | null>(null)
  const [feedbackSubmitSuccess, setFeedbackSubmitSuccess] = useState(false)
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false)
  const [feedbackThreads, setFeedbackThreads] = useState<FeedbackHistoryThread[]>([])
  const [isFeedbackHistoryLoading, setIsFeedbackHistoryLoading] = useState(false)
  const [feedbackHistoryError, setFeedbackHistoryError] = useState<string | null>(null)
  const [isNativeAppRuntime, setIsNativeAppRuntime] = useState(false)
  const [nativeAppUpdate, setNativeAppUpdate] = useState<NativeAppUpdateDetail | null>(null)
  const [isExportingConversation, setIsExportingConversation] = useState(false)
  const [nativeBannerLayout, setNativeBannerLayout] = useState<NativeUiBannerLayoutEventDetail | null>(null)
  const [nativeBottomBarClearancePx, setNativeBottomBarClearancePx] = useState<number | null>(null)
  const [isComposerOpen, setIsComposerOpen] = useState(false)
  // The game's composer is up (only while the game is, in a room the viewer can write to).
  const hashRushGameChatShown = hashRushGameOpen && hashRushGameChatMode !== null && Boolean(conversationId) && !isBlockedCounterpart
  // What the bottom bar shows: the keyboard composer or voice (Start). Over the
  // game it is the game's own mode; the room's saved one (isComposerOpen) stays.
  // The call screen of a 1:1 voice talk has the text box, never the Start bar.
  const composerShown = hashRushGameChatShown ? hashRushGameChatMode === 'text' : isComposerOpen || isDuoCall
  // The composer's text box has focus (its keyboard, not the game's, is up).
  const [isComposerTextareaFocused, setIsComposerTextareaFocused] = useState(false)
  // The message the next one sent replies to: typed, voice or photo (set from a bubble's menu).
  const [replyTarget, setReplyTarget] = useState<MessageReplyReference | null>(null)
  const [isAttachmentMenuOpen, setIsAttachmentMenuOpen] = useState(false)
  // The "hold to talk" bar stands in the bottom bar's place, for this room.
  const [voiceMessageBarFor, setVoiceMessageBarFor] = useState<string | null>(null)
  const [composerHasDraft, setComposerHasDraft] = useState(false)
  const [composerTextareaHeightPx, setComposerTextareaHeightPx] = useState(COMPOSER_TEXTAREA_MIN_HEIGHT_PX)
  const [keyboardViewportInsetPx, setKeyboardViewportInsetPx] = useState(0)
  // The keyboard's height the last time it was up: the "+" panel takes its place.
  const [lastKeyboardHeightPx, setLastKeyboardHeightPx] = useState(0)
  const [actionPanelOpenFor, setActionPanelOpenFor] = useState<'text' | 'voice' | null>(null)
  // Closing the "+" panel back to the keyboard: its room stays reserved until
  // the keyboard has risen into it, so the bar does not drop and rise again.
  const [actionPanelKeyboardReturnPending, setActionPanelKeyboardReturnPending] = useState(false)
  const actionPanelKeyboardReturnCleanupRef = useRef<(() => void) | null>(null)
  // Set for the frame in which Android's keyboard took the panel's room, so the
  // bar lands at once instead of easing down from where the panel held it.
  const [bottomBarSnap, setBottomBarSnap] = useState(false)
  const actionPanelOpenForRef = useRef<'text' | 'voice' | null>(null)
  useEffect(() => {
    actionPanelOpenForRef.current = actionPanelOpenFor
  }, [actionPanelOpenFor])
  // Closed by a tap outside it or the back button, the panel slides down like
  // the keyboard: it stays drawn until it is off the screen.
  const [actionPanelSlidingDown, setActionPanelSlidingDown] = useState(false)
  const slideActionPanelDown = useCallback(() => {
    setActionPanelOpenFor(null)
    setActionPanelSlidingDown(true)
  }, [])
  useEffect(() => {
    if (!actionPanelSlidingDown) return
    const timer = setTimeout(() => setActionPanelSlidingDown(false), KEYBOARD_CLOSE_EASE_MS + 30)
    return () => clearTimeout(timer)
  }, [actionPanelSlidingDown])
  const holdActionPanelRoomForKeyboard = useCallback(() => {
    actionPanelKeyboardReturnCleanupRef.current?.()
    setActionPanelKeyboardReturnPending(true)
    const release = () => {
      actionPanelKeyboardReturnCleanupRef.current?.()
      actionPanelKeyboardReturnCleanupRef.current = null
      setActionPanelKeyboardReturnPending(false)
    }
    // iOS reports the rising keyboard as a visual-viewport inset, and the bar
    // sits on the taller of the two. Android shrinks the WebView for it
    // (adjustResize) and reports no inset, so holding the panel's room on top of
    // the shrunk page counted the keyboard twice: the bar flew up under the
    // header for a second (Galaxy S9, QA 12-12). Let go as soon as the page
    // shrinks; the timer stays as the fallback.
    const baseInnerHeight = window.innerHeight
    const handleResize = () => {
      if (baseInnerHeight - window.innerHeight < ACTION_PANEL_KEYBOARD_RESIZE_MIN_PX) return
      // React gets to the next render a few hundred ms after this resize on
      // a busy page (Galaxy S9: ~370 ms), and the bar stays lifted that long.
      // Put it on the keyboard now; the render then writes the same value.
      const bar = bottomBarRef.current
      if (bar) {
        bar.style.transition = 'none'
        bar.style.paddingBottom = `max(calc(env(safe-area-inset-bottom, 0px) + ${COMPOSER_MODE_BOTTOM_MARGIN_PX}px), ${COMPOSER_MODE_BOTTOM_MARGIN_PX}px)`
      }
      setBottomBarSnap(true)
      release()
    }
    const timer = window.setTimeout(release, ACTION_PANEL_KEYBOARD_RETURN_HOLD_MS)
    window.addEventListener('resize', handleResize)
    actionPanelKeyboardReturnCleanupRef.current = () => {
      window.clearTimeout(timer)
      window.removeEventListener('resize', handleResize)
    }
  }, [])
  useEffect(() => () => {
    actionPanelKeyboardReturnCleanupRef.current?.()
  }, [])
  useEffect(() => {
    if (!bottomBarSnap) return
    let frame = window.requestAnimationFrame(() => {
      frame = window.requestAnimationFrame(() => setBottomBarSnap(false))
    })
    return () => window.cancelAnimationFrame(frame)
  }, [bottomBarSnap])
  const [floatingToastMessage, setFloatingToastMessage] = useState('')
  const silenceSliderUpgradeToastLastShownAtRef = useRef(0)
  const floatingToastTimerRef = useRef<number | null>(null)
  const effectiveTranslationLanguages = useMemo(
    () => selectedLanguages,
    [selectedLanguages],
  )
  // Room languages only another member picked: sky-blue in the language
  // selector, but never in the header button, the display-language options or
  // the message bubbles. Keyed by content so bubble rows keep their memo.
  const othersOnlyLanguagesKey = resolveLanguageSelectorOthersOnlyLanguages(
    [...effectiveTranslationLanguages, ...conversationSelectedLanguages],
    ownSelectedLanguages,
  ).join(',')
  const othersOnlyLanguages = useMemo(
    () => (othersOnlyLanguagesKey ? othersOnlyLanguagesKey.split(',') : []),
    [othersOnlyLanguagesKey],
  )
  const normalizedDisplayLanguageOptions = useMemo(
    () => sanitizeSttLanguageUnion([
      ...effectiveTranslationLanguages,
      ...conversationSelectedLanguages,
    ]).filter((language) => !othersOnlyLanguages.includes(language)),
    [
      conversationSelectedLanguages,
      effectiveTranslationLanguages,
      othersOnlyLanguages,
    ],
  )
  const resolvedDefaultDisplayLanguage = useMemo(() => {
    const requestedLanguage = canonicalizeSttLanguageCode(defaultDisplayLanguage || '')
    if (requestedLanguage && normalizedDisplayLanguageOptions.includes(requestedLanguage)) {
      return requestedLanguage
    }

    for (const preferredLanguage of normalizedPreferredDisplayLanguages) {
      if (normalizedDisplayLanguageOptions.includes(preferredLanguage)) {
        return preferredLanguage
      }
    }

    return normalizedDisplayLanguageOptions[0] || null
  }, [
    defaultDisplayLanguage,
    normalizedDisplayLanguageOptions,
    normalizedPreferredDisplayLanguages,
  ])
  const displayLanguageSelectionKey = [
    resolvedDefaultDisplayLanguage || 'none',
    normalizedPreferredDisplayLanguages.join(','),
    normalizedDisplayLanguageOptions.join(','),
  ].join('|')
  const languageSelectorButtonLanguages = useMemo(
    () => buildLanguageSelectorButtonCodes(
      selectedLanguages.filter((language) => !othersOnlyLanguages.includes(language)),
      [],
    ),
    [othersOnlyLanguages, selectedLanguages],
  )

  const {
    ttsEnabled: isSoundEnabled,
    aecEnabled,
  } = useTtsSettings()
  const [speakingItem, setSpeakingItem] = useState<SpeakingTtsItem | null>(null)
  const [pendingManualTtsTarget, setPendingManualTtsTarget] = useState<BubbleTtsTarget | null>(null)
  // Earphone mode (auto-read). Separate from the fixed-off TTS setting above.
  const earphoneModePreference = useSyncExternalStore(
    subscribeEarphoneModePreference,
    getEarphoneModePreferenceSnapshot,
    getEarphoneModePreferenceServerSnapshot,
  )
  // In a voice talk the room's speaker button is locked and off: the
  // interpreter reads translations on the call itself. The kept preference
  // is untouched and applies again after the call.
  const earphoneModeEnabled = voiceTalkState.joined ? false : earphoneModePreference
  const nativeAudioRoute = useSyncExternalStore(
    subscribeNativeAudioRoute,
    getNativeAudioRouteSnapshot,
    getNativeAudioRouteServerSnapshot,
  )
  const earphoneModeSupported = isEarphoneModeControlSupported(nativeAudioRoute)
  // The speak trial is speaker mode unless earphones are really in (owner, 2026-11-25).
  const speakerMode = isSpeakerModeClient() || Boolean(trialSpeechLength)
  const earphoneModeGate = resolveEarphoneModeGate({
    supported: earphoneModeSupported,
    enabled: earphoneModeEnabled,
    earphonesConnected: nativeAudioRoute.earphonesConnected,
    earphonesRequired: !speakerMode && !voiceTalkState.joined,
  })
  // Speaker mode is the default name in 2.3.2+; with earphones in, the same
  // mode is earphone mode again (and may also capture other apps' sound).
  const speakerModeOnSpeaker = speakerMode && !nativeAudioRoute.earphonesConnected
  const earphoneModeBaseCopy = useMemo(() => resolveLivePhoneDemoEarphoneModeCopy(uiLocale), [uiLocale])
  const earphoneModeCopy = useMemo(() => (
    speakerModeOnSpeaker ? { ...earphoneModeBaseCopy, label: earphoneModeBaseCopy.speakerLabel } : earphoneModeBaseCopy
  ), [earphoneModeBaseCopy, speakerModeOnSpeaker])
  // Speaker mode plays the translation out loud, so its sound reaches the
  // microphone at full strength and drowns the user's voice. The system echo
  // canceller is on only while it reads aloud without earphones; every other
  // mode, and the same mode with earphones in, keeps it off.
  const speakerModeAecEnabled = speakerModeOnSpeaker && earphoneModeGate.autoReadActive
  // Reading translations aloud uses Hash. Turning it on opens the mode's own
  // notice, which states the rates (a toast there sat on its confirm button),
  // so only turning it off is a toast. Not inside a voice talk, whose own
  // switches say it.
  const coinRateReadAloudRef = useRef(earphoneModeGate.autoReadActive)
  useEffect(() => {
    if (coinRateReadAloudRef.current === earphoneModeGate.autoReadActive) return
    coinRateReadAloudRef.current = earphoneModeGate.autoReadActive
    if (!earphoneModeGate.autoReadActive && !voiceTalkState.joined) showCoinRateToast('read_aloud', false, uiLocale)
  }, [earphoneModeGate.autoReadActive, uiLocale, voiceTalkState.joined])
  const [earphoneModeNoticeOpen, setEarphoneModeNoticeOpen] = useState(false)
  // Warns, once per earphone-mode session, that Start is about to open the
  // system screen broadcast / sharing prompt, so it does not come as a shock.
  const [screenCaptureNoticeOpen, setScreenCaptureNoticeOpen] = useState(false)
  const screenCaptureNoticeAcknowledgedRef = useRef(false)
  // "Don't show this again" starts checked: most users see the notice once.
  const [screenCaptureNoticeDontShowAgain, setScreenCaptureNoticeDontShowAgain] = useState(true)
  // Device audio: translate what other apps play instead of the microphone.
  // Picked in the earphone-mode notice, on shells that can capture it, unless
  // the server's kill switch (DEVICE_AUDIO_CAPTURE_ENABLED*) turned it off.
  const nativeDeviceAudioCapable = useSyncExternalStore(
    subscribeNativeDeviceAudioCapability,
    getNativeDeviceAudioCapabilitySnapshot,
    getNativeDeviceAudioCapabilityServerSnapshot,
  )
  const deviceAudioCaptureSwitch = useDeviceAudioCaptureSwitch()
  const nativeDeviceAudioSupported = resolveNativeDeviceAudioSupported({
    shellCapable: nativeDeviceAudioCapable,
    serverSwitch: deviceAudioCaptureSwitch,
    isIOS: isLikelyIOSPlatform(),
  })
  const sttCaptureSourcePick = useSyncExternalStore(
    subscribeSttCaptureSourcePick,
    getSttCaptureSourcePickSnapshot,
    getSttCaptureSourcePickServerSnapshot,
  )
  // Outside earphone mode: picked when earphones went in mid-session.
  const deviceAudioOptIn = useSyncExternalStore(
    subscribeDeviceAudioOptIn,
    getDeviceAudioOptInSnapshot,
    getDeviceAudioOptInServerSnapshot,
  )
  // Without earphones, speaker mode listens to the microphone only: no screen
  // broadcast, no capture of other apps' sound.
  const sttCaptureSource = resolveEffectiveSttCaptureSource({
    // A call writes down the microphone only, never other apps' sound.
    supported: nativeDeviceAudioSupported && !speakerModeOnSpeaker && !voiceTalkState.joined && !trialSpeechLength,
    earphoneModeEnabled,
    deviceAudioOptIn,
    pick: sttCaptureSourcePick,
  })
  // Which microphone records while earphones are in: the phone's, unless the
  // earphones were picked in the room menu or on my page. Never asked: the
  // phone's is what translation needs almost always.
  const nativeEarphoneMicrophoneCapable = useSyncExternalStore(
    subscribeNativeEarphoneMicrophoneCapability,
    getNativeEarphoneMicrophoneCapabilitySnapshot,
    getNativeEarphoneMicrophoneCapabilityServerSnapshot,
  )
  const earphoneMicrophonePick = useSyncExternalStore(
    subscribeEarphoneMicrophonePick,
    getEarphoneMicrophonePickSnapshot,
    getEarphoneMicrophonePickServerSnapshot,
  )
  const earphoneMicrophoneEnabled = resolveEarphoneMicrophoneEnabled(earphoneMicrophonePick)
  // The read language (L) picked in the notice. Session state only: never
  // persisted, dropped on every on/off edge (see the reset below).
  const [earphoneModeReadLanguagePick, setEarphoneModeReadLanguagePick] = useState<EarphoneModeReadLanguagePick | null>(null)
  const [earphoneQueuedPlaybackKeys, setEarphoneQueuedPlaybackKeys] = useState<readonly string[]>([])
  const earphoneAutoReadArmedRef = useRef(false)
  const earphoneAutoReadControllerRef = useRef<EarphoneAutoReadController | null>(null)
  const earphoneAutoReadPumpTimerRef = useRef<number | null>(null)
  // Bumped whenever the player moves on or is stopped; a handler of an older
  // clip must not touch the current one.
  const currentTtsClipSeqRef = useRef(0)
  const currentTtsItemRef = useRef<{ playbackKey: string, mode: TtsQueueItem['mode'], seq: number } | null>(null)
  // The manual request (by sequence) still waiting for its audio.
  const manualTtsPendingSeqRef = useRef<number | null>(null)
  const utterancesRef = useRef<Utterance[]>([])
  const nativePipStateRef = useRef<NativePipState | null>(null)
  const nativePipActiveRef = useRef(false)
  const nativePipConversationIdRef = useRef('')
  const nativePipSttRunningRef = useRef(false)
  const nativePipPlaybackRequestRef = useRef<boolean | null>(null)
  const nativePipLastSyncedPlaybackStateRef = useRef<{
    conversationId: string
    playing: boolean
  } | null>(null)
  const nativePipPlaybackGenerationRef = useRef(0)
  const nativePipPlaybackQueueRef = useRef<Promise<void>>(Promise.resolve())
  const nativePipStartRecordingRef = useRef<() => Promise<void>>(async () => {})
  const nativePipStopRecordingRef = useRef<(
    options?: { forceNativeStop?: boolean }
  ) => Promise<void>>(async () => {})
  const playerAudioRef = useRef<HTMLAudioElement | null>(null)
  const currentAudioUrlRef = useRef<string | null>(null)
  // The streamed clip now playing; its download is cancelled when it is cut.
  const currentStreamClipRef = useRef<StreamingTtsClip | null>(null)
  // Whether the last TTS answer was a stream (null: none yet). A server that
  // answers with whole clips keeps the larger auto-read prefetch.
  const lastTtsAnswerStreamedRef = useRef<boolean | null>(null)
  const ttsQueueRef = useRef<TtsQueueItem[]>([])
  // Soniox v6 agent text: what the playing TTS clip says, sent to STT timed to
  // playback so the echo of our own voice is dropped from the transcript.
  const sendAgentTextRef = useRef<((text: string, endOfSegment: boolean) => void) | null>(null)
  const [ttsAgentText] = useState(() => new TtsAgentTextScheduler({
    send: (text, endOfSegment) => sendAgentTextRef.current?.(text, endOfSegment),
  }))
  const ttsAgentTextClipRef = useRef<TtsAgentTextClip | null>(null)
  const isTtsProcessingRef = useRef(false)
  const ttsWaitTimerRef = useRef<number | null>(null)
  const nativeTtsPlaybackSeqRef = useRef(0)
  const activeNativeTtsPlaybackIdRef = useRef<string | null>(null)
  const activeNativeTtsUtteranceIdRef = useRef<string | null>(null)
  const nativeTtsEventTimerRef = useRef<number | null>(null)
  const isAudioPrimedRef = useRef(false)
  const ttsAudioContextRef = useRef<AudioContext | null>(null)
  const ttsGainNodeRef = useRef<GainNode | null>(null)
  const ttsNeedsUnlockRef = useRef(false)
  const processTtsQueueRef = useRef<() => void>(() => {})
  const stopClickResumeTimerIdsRef = useRef<number[]>([])
  const manualTtsRequestSeqRef = useRef(0)
  // A Listen request still waiting for its answer; a newer tap aborts it.
  const manualTtsAbortRef = useRef<AbortController | null>(null)
  const accountPreferencesSyncTimerRef = useRef<number | null>(null)
  const accountPreferencesSyncRetryTimerRef = useRef<number | null>(null)
  const accountPreferencesSyncRetryAttemptRef = useRef(0)
  const accountPreferencesSyncInFlightRef = useRef<Promise<void> | null>(null)
  const accountPreferencesSyncQueuedRef = useRef(false)
  const accountPreferencesSyncRunnerRef = useRef<() => void>(() => {})
  const accountPreferencesComponentMountedRef = useRef(true)
  const selectedLanguagesChangePendingRef = useRef(false)
  const speechLanguagesChangePendingRef = useRef(false)
  const selectedLanguagesRef = useRef<string[]>(selectedLanguages)
  const speechLanguagesRef = useRef<string[]>(speechLanguages)
  const langSelectorButtonRef = useRef<HTMLButtonElement | null>(null)
  const headerRef = useRef<HTMLDivElement | null>(null)
  const coinLocale = resolveAppSupportedLocaleTag(uiLocale) ?? DEFAULT_LOCALE
  const coinWallet = useCoinWallet().wallet
  const coinTtsCostNotice = isCoinBillingActive(coinWallet) && !isUsageFree(coinWallet) && coinWallet.rates
    ? fillCoinCopy(getCoinCopy(coinLocale).ttsCostNotice, {
        stt: Math.round(coinWallet.rates.sttCoinsPerMinute),
        tts: Math.round(coinWallet.rates.voiceWithTtsCoinsPerMinute),
      })
    : null
  const menuButtonRef = useRef<HTMLButtonElement | null>(null)
  const textSizeDropdownRef = useRef<HTMLDivElement | null>(null)
  const textSizeButtonRef = useRef<HTMLButtonElement | null>(null)
  const translationModelDropdownRef = useRef<HTMLDivElement | null>(null)
  const translationModelButtonRef = useRef<HTMLButtonElement | null>(null)
  const ttsModelDropdownRef = useRef<HTMLDivElement | null>(null)
  const ttsModelButtonRef = useRef<HTMLButtonElement | null>(null)
  const bubbleDisplayModeDropdownRef = useRef<HTMLDivElement | null>(null)
  const bubbleDisplayModeButtonRef = useRef<HTMLButtonElement | null>(null)
  const menuHistoryDepthRef = useRef(readInitialMenuHistoryDepth().depth)
  const menuHistoryTargetDepthRef = useRef<number | null>(null)
  // Menu depths opened without their own history entry: the header's
  // participants button jumps straight to depth 2, so depth 1 (the menu root)
  // was never pushed and going back from there closes the menu.
  const menuHistorySkippedDepthRef = useRef(0)
  const menuIosHistorySettleRef = useRef<{ depth: number, expiresAt: number } | null>(null)
  const deleteAccountCancelButtonRef = useRef<HTMLButtonElement | null>(null)
  const deleteConversationCancelButtonRef = useRef<HTMLButtonElement | null>(null)
  const renameConversationInputRef = useRef<HTMLInputElement | null>(null)
  const composerTextareaRef = useRef<HTMLTextAreaElement | null>(null)
  const composerDraftRef = useRef('')
  // Restored text mode must not steal focus during a programmatic room
  // transition. Only an explicit user toggle may request the keyboard.
  const composerFocusRequestedRef = useRef(false)
  const bottomBarRef = useRef<HTMLDivElement | null>(null)
  const persistedInputModeRef = useRef<LivePhoneDemoInputMode | null>(null)
  const lastNativeBottomBarClearancePxRef = useRef<number | null>(null)
  const feedbackHistoryLoadedRef = useRef(false)
  const initialDefaultFeedbackEmailRef = useRef(defaultFeedbackEmail.trim())
  const [hasHydratedFeedbackDraft, setHasHydratedFeedbackDraft] = useState(false)
  const [hasHydratedLocalUiPreferences, setHasHydratedLocalUiPreferences] = useState(false)
  const [hasHydratedComposerDraft, setHasHydratedComposerDraft] = useState(false)
  // A mount that starts with the menu already open (restored from
  // history.state — see readInitialMenuHistoryDepth) isn't the user
  // "opening" the menu, so it shouldn't play the slide-in entrance: both
  // SlideSurface layers below (the sheet itself and its sub-screen surface)
  // otherwise always animate in from off-screen on mount regardless of
  // their initial `open` value, which is what turned a restored participants
  // panel into a room -> root menu -> participants flip-through. Any real,
  // live depth change still resets this to 'animate' via
  // applyMenuNavigationDepth's screenTransitionMode.
  const [menuScreenTransitionMode, setMenuScreenTransitionMode] = useState<LivePhoneDemoMenuTransitionMode>(() => (
    readInitialMenuHistoryDepth().depth > 0 ? 'instant' : 'animate'
  ))
  const accountPreferencesHydrationGenerationRef = useRef(0)
  const [accountPreferencesRequestedHydrationGeneration, setAccountPreferencesRequestedHydrationGeneration] = useState(0)
  const [accountPreferencesHydratedGeneration, setAccountPreferencesHydratedGeneration] = useState(0)
  const [accountPreferencesSuccessfulHydrationGeneration, setAccountPreferencesSuccessfulHydrationGeneration] = useState(0)
  const [translationModelUserSelectedSinceHydrationStart, setTranslationModelUserSelectedSinceHydrationStart] = useState(false)
  const [ttsModelUserSelectedSinceHydrationStart, setTtsModelUserSelectedSinceHydrationStart] = useState(false)
  const initialAccountHydrationWithoutCacheRef = useRef(false)
  const accountPreferencesHydratedFromServerRef = useRef(false)
  const translationModelUserSelectedSinceHydrationStartRef = useRef(false)
  const ttsModelUserSelectedSinceHydrationStartRef = useRef(false)
  const accountPreferencesLastSyncedStateKeyRef = useRef<string | null>(null)
  const accountPreferencesPendingSyncRef = useRef(
    initialCachedAccountPreferencesSnapshot?.pendingSync === true,
  )
  const silenceFinalizeLockedDescriptionId = useId()
  const textSizeListboxId = useId()
  const translationModelListboxId = useId()
  const ttsModelListboxId = useId()
  const bubbleDisplayModeListboxId = useId()
  const legacyNativeBannerPositionFromQuery = useNativeBannerPositionFromSearch('nativeBannerPosition')
  const nativeConversationBannerPositionFromQuery = useNativeBannerPositionFromSearch('nativeConversationBannerPosition')
  const nativeBannerPositionFromQuery = nativeConversationBannerPositionFromQuery ?? legacyNativeBannerPositionFromQuery

  const showFloatingToast = useCallback((message: string) => {
    const normalizedMessage = message.trim()
    if (!normalizedMessage) return
    if (floatingToastTimerRef.current) {
      clearTimeout(floatingToastTimerRef.current)
    }
    setFloatingToastMessage(normalizedMessage)
    floatingToastTimerRef.current = window.setTimeout(() => {
      setFloatingToastMessage('')
    }, 1500)
  }, [])
  const latestAccountPreferencesRef = useRef<LivePhoneDemoAccountPreferences>({
    textSizeLevel: initialCachedAccountPreferences?.textSizeLevel ?? DEFAULT_TEXT_SIZE_LEVEL,
    sonioxManualFinalizeSilenceMs:
      initialCachedAccountPreferences?.sonioxManualFinalizeSilenceMs ?? DEFAULT_SONIOX_SILENCE_MS,
    sonioxEndpointMaxDelayMs:
      initialCachedAccountPreferences?.sonioxEndpointMaxDelayMs ?? DEFAULT_SONIOX_ENDPOINT_MAX_DELAY_MS,
    sonioxEndpointTuningStep:
      initialCachedAccountPreferences?.sonioxEndpointTuningStep ?? DEFAULT_SONIOX_ENDPOINT_TUNING_STEP,
    translationModel:
      initialCachedAccountPreferences?.translationModel ?? DEFAULT_SELECTABLE_TRANSLATION_MODEL,
    ttsModel: initialCachedAccountPreferences?.ttsModel ?? null,
    adBannerPosition: initialCachedAccountPreferences?.adBannerPosition ?? null,
    inputMode: initialCachedAccountPreferences?.inputMode ?? DEFAULT_INPUT_MODE,
    speakerEnabled: initialCachedAccountPreferences?.speakerEnabled ?? DEFAULT_SPEAKER_ENABLED,
    echoAllowed: initialCachedAccountPreferences?.echoAllowed ?? DEFAULT_ECHO_ALLOWED,
    bubbleDisplayMode:
      initialCachedAccountPreferences?.bubbleDisplayMode ?? DEFAULT_BUBBLE_DISPLAY_MODE,
    sttSegmentationMode:
      initialCachedAccountPreferences?.sttSegmentationMode ?? DEFAULT_STT_SEGMENTATION_PREFERENCE,
  })
  const latestAccountPreferences = useMemo<LivePhoneDemoAccountPreferences>(() => ({
    textSizeLevel,
    sonioxManualFinalizeSilenceMs,
    sonioxEndpointMaxDelayMs,
    sonioxEndpointTuningStep,
    translationModel,
    ttsModel,
    adBannerPosition,
    inputMode: isComposerOpen ? 'text' : 'voice',
    speakerEnabled: isSoundEnabled,
    echoAllowed: !aecEnabled,
    bubbleDisplayMode,
    sttSegmentationMode,
  }), [adBannerPosition, aecEnabled, bubbleDisplayMode, isComposerOpen, isSoundEnabled, sonioxEndpointMaxDelayMs, sonioxEndpointTuningStep, sonioxManualFinalizeSilenceMs, sttSegmentationMode, textSizeLevel, translationModel, ttsModel])
  const normalizedDefaultFeedbackEmail = defaultFeedbackEmail.trim()
  const displayedAdBannerPosition = resolveDisplayedLivePhoneDemoAdBannerPosition({
    preferredPosition: adBannerPosition,
    nativeLayoutPosition: normalizeLivePhoneDemoAdBannerPosition(nativeBannerLayout?.position),
    queryPosition: nativeBannerPositionFromQuery,
    isNativeAppRuntime,
    sessionOverridePosition: sessionAdBannerPositionOverride,
  })
  const selectedTranslationModelOption = useMemo(
    () => TRANSLATION_MODEL_OPTIONS.find((option) => option.value === translationModel) || TRANSLATION_MODEL_OPTIONS[0],
    [translationModel],
  )
  // What the server will actually use: the explicit choice, else the default.
  const effectiveTtsModel: UserSelectableTtsModel = ttsModel ?? DEFAULT_SELECTABLE_TTS_MODEL
  const selectedTtsModelOption = useMemo(
    () => TTS_MODEL_OPTIONS.find((option) => option.value === effectiveTtsModel) || TTS_MODEL_OPTIONS[0],
    [effectiveTtsModel],
  )
  const requestTranslationModel = useMemo<UserSelectableTranslationModel | undefined>(() => {
    return shouldSendTranslationModelPreference({
      allowSync: enableAccountPreferencesSync,
      requestedHydrationGeneration: accountPreferencesRequestedHydrationGeneration,
      successfulHydrationGeneration: accountPreferencesSuccessfulHydrationGeneration,
      userSelectedSinceHydrationStart: translationModelUserSelectedSinceHydrationStart,
    }) ? translationModel : undefined
  }, [
    accountPreferencesRequestedHydrationGeneration,
    accountPreferencesSuccessfulHydrationGeneration,
    enableAccountPreferencesSync,
    translationModel,
    translationModelUserSelectedSinceHydrationStart,
  ])
  // Sent on every TTS request (no DB lookup on the TTS path) once the user picked
  // a model. Undefined -> server default (soniox-tts-rt-v2).
  const requestTtsModel = useMemo<UserSelectableTtsModel | undefined>(() => {
    return resolveRequestTtsModel(ttsModel, {
      allowSync: enableAccountPreferencesSync,
      requestedHydrationGeneration: accountPreferencesRequestedHydrationGeneration,
      successfulHydrationGeneration: accountPreferencesSuccessfulHydrationGeneration,
      userSelectedSinceHydrationStart: ttsModelUserSelectedSinceHydrationStart,
    })
  }, [
    accountPreferencesRequestedHydrationGeneration,
    accountPreferencesSuccessfulHydrationGeneration,
    enableAccountPreferencesSync,
    ttsModel,
    ttsModelUserSelectedSinceHydrationStart,
  ])
  const isNativeMenuOverlayVisible = langSelectorOpen || menuOpen || menuScreen !== 'root' || isAttachmentMenuOpen
  const shouldShowDebugWebViewRemountMenuItem = isNativeAppRuntime && shouldEnableNativeDebugWebViewRemount({
    rawUrl: typeof window === 'undefined' ? '' : window.location.href,
    isDevelopmentMode: process.env.NODE_ENV !== 'production',
  })
  const isNativeIosPipAvailable = isNativeAppRuntime
    && isNativeIosAppRuntime()
    && supportsNativePipNamespace(clientApiNamespace)
  nativePipConversationIdRef.current = conversationId?.trim() || ''

  const commitLocalAccountPreferences = useCallback((
    nextPreferences: LivePhoneDemoAccountPreferences,
  ) => {
    const merged = commitAccountPreferencesEdit(
      accountPreferencesCacheIdentity,
      latestAccountPreferencesRef.current,
      nextPreferences,
      isLegacySonioxSilenceSliderNamespace(clientApiNamespace),
    )
    accountPreferencesPendingSyncRef.current = readCachedAccountPreferencesSnapshot(
      accountPreferencesCacheIdentity,
      isLegacySonioxSilenceSliderNamespace(clientApiNamespace),
    )?.pendingSync === true
    latestAccountPreferencesRef.current = merged
    return merged
  }, [accountPreferencesCacheIdentity])

  const applySharedAccountPreferences = useCallback((preferences: LivePhoneDemoAccountPreferences) => {
    latestAccountPreferencesRef.current = preferences
    setTextSizeLevel(preferences.textSizeLevel)
    setSonioxManualFinalizeSilenceMs(preferences.sonioxManualFinalizeSilenceMs)
    setSttSegmentationMode(preferences.sttSegmentationMode)
    setSonioxEndpointMaxDelayMs(preferences.sonioxEndpointMaxDelayMs)
    setSonioxEndpointTuningStep(preferences.sonioxEndpointTuningStep)
    setTranslationModel(preferences.translationModel)
    setTtsModel(preferences.ttsModel ?? null)
    setBubbleDisplayMode(preferences.bubbleDisplayMode)
    setAdBannerPosition(preferences.adBannerPosition)
  }, [])

  useEffect(() => {
    const update = () => {
      const snapshot = readCachedAccountPreferencesSnapshot(
        accountPreferencesCacheIdentity,
        isLegacySonioxSilenceSliderNamespace(clientApiNamespace),
      )
      if (!snapshot) return
      accountPreferencesPendingSyncRef.current = snapshot.pendingSync
      if (!snapshot.pendingSync) {
        accountPreferencesLastSyncedStateKeyRef.current = serializeAccountPreferencesSyncState(snapshot.preferences)
      }
      applySharedAccountPreferences(snapshot.preferences)
    }
    const unsubscribe = subscribeAccountPreferences(accountPreferencesCacheIdentity, update)
    // Close the render-to-subscribe gap without updating state in this effect.
    let cancelled = false
    queueMicrotask(() => { if (!cancelled) update() })
    return () => { cancelled = true; unsubscribe() }
  }, [accountPreferencesCacheIdentity, applySharedAccountPreferences])

  useEffect(() => {
    accountPreferencesComponentMountedRef.current = true
    return () => {
      accountPreferencesComponentMountedRef.current = false
    }
  }, [])

  useEffect(() => {
    latestAccountPreferencesRef.current = latestAccountPreferences
  }, [latestAccountPreferences])

  const syncComposerTextareaHeight = useCallback((textarea: HTMLTextAreaElement | null) => {
    const nextHeight = resizeComposerTextarea(textarea)
    setComposerTextareaHeightPx((current) => current === nextHeight ? current : nextHeight)
    return nextHeight
  }, [])

  const focusComposerTextarea = useCallback(() => {
    const textarea = composerTextareaRef.current
    if (!textarea) return

    textarea.focus({ preventScroll: true })
    const cursor = textarea.value.length
    textarea.setSelectionRange(cursor, cursor)
  }, [])

  useEffect(() => {
    if (!normalizedDefaultFeedbackEmail) return
    if (feedbackEmailEdited) return
    setFeedbackEmail(normalizedDefaultFeedbackEmail)
  }, [feedbackEmailEdited, normalizedDefaultFeedbackEmail])

  useEffect(() => {
    setRenameConversationValue(conversationTitle ?? '')
  }, [conversationTitle])

  useEffect(() => {
    setDisplayConversationTitle(conversationTitle ?? '')
  }, [conversationTitle])

  useLayoutEffect(() => {
    let cancelled = false
    const schedule = typeof queueMicrotask === 'function'
      ? queueMicrotask
      : (callback: () => void) => { void Promise.resolve().then(callback) }

    schedule(() => {
      if (cancelled) return

      const persistedDraft = readPersistedFeedbackDraft()
      if (persistedDraft) {
        setFeedbackCategory(persistedDraft.category)
        setFeedbackMessage(persistedDraft.message)
        setFeedbackEmail(persistedDraft.email)
        setFeedbackEmailEdited(
          persistedDraft.emailEdited
          || (
            persistedDraft.email.trim().length > 0
            && persistedDraft.email.trim() !== initialDefaultFeedbackEmailRef.current
          ),
        )
      }
      setHasHydratedFeedbackDraft(true)
    })

    return () => {
      cancelled = true
    }
  }, [])

  // Hydrate persisted preferences before paint without tripping the
  // react-hooks/set-state-in-effect rule.
  useLayoutEffect(() => {
    let cancelled = false
    const schedule = typeof queueMicrotask === 'function'
      ? queueMicrotask
      : (callback: () => void) => { void Promise.resolve().then(callback) }

    schedule(() => {
      if (cancelled) return

      const next = readPersistedLivePhoneDemoPreferences(fallbackLanguages)
      persistedInputModeRef.current = initialCachedAccountPreferences?.inputMode ?? next.inputMode
      const nextIsSilenceFinalizeSliderLocked = isLegacySonioxSilenceSliderNamespace(clientApiNamespace)
      setIsSilenceFinalizeSliderLocked(nextIsSilenceFinalizeSliderLocked)
      if (!conversationId) {
        setSelectedLanguages(next.selectedLanguages)
        setOwnSelectedLanguages(next.selectedLanguages)
        setSpeechLanguages(next.speechLanguages)
        setTranslationLanguagesLinked(next.translationLanguagesLinked)
      }
      setTextSizeLevel(initialCachedAccountPreferences?.textSizeLevel ?? next.textSizeLevel)
      setAdBannerPosition(initialCachedAccountPreferences?.adBannerPosition ?? next.adBannerPosition)
      composerFocusRequestedRef.current = false
      setIsComposerOpen((current) => resolveHydratedComposerOpenState({
        currentIsComposerOpen: current,
        persistedInputMode: initialCachedAccountPreferences?.inputMode ?? next.inputMode,
      }))
      const persistedComposerDraft = readPersistedComposerDraft(composerDraftStorageKey)
      composerDraftRef.current = persistedComposerDraft
      setComposerHasDraft(persistedComposerDraft.trim().length > 0)
      setHasHydratedLocalUiPreferences(true)
      setHasHydratedComposerDraft(true)
    })

    return () => {
      cancelled = true
    }
  }, [composerDraftStorageKey, conversationId, fallbackLanguages, initialCachedAccountPreferences])

  useEffect(() => {
    if (!conversationId) return

    let cancelled = false
    const schedule = typeof queueMicrotask === 'function'
      ? queueMicrotask
      : (callback: () => void) => { void Promise.resolve().then(callback) }

    schedule(() => {
      if (cancelled) return

      const nextSelectedLanguages = conversationSelectedLanguages
      setSelectedLanguages((current) => {
        if (areLanguageSelectionsEqual(current, nextSelectedLanguages)) {
          return current
        }

        return [...nextSelectedLanguages]
      })
      const nextOwnSelectedLanguages = conversationOwnSelectedLanguages
      setOwnSelectedLanguages((current) => {
        if (areLanguageSelectionsEqual(current, nextOwnSelectedLanguages)) {
          return current
        }

        return [...nextOwnSelectedLanguages]
      })
      setSpeechLanguages((current) => {
        if (areLanguageSelectionsEqual(current, conversationSpeechLanguages)) {
          return current
        }

        return [...conversationSpeechLanguages]
      })
      setTranslationLanguagesLinked(conversationTranslationLanguagesLinked)
    })

    return () => {
      cancelled = true
    }
  }, [
    conversationId,
    conversationSelectedLanguages,
    conversationOwnSelectedLanguages,
    conversationSpeechLanguages,
    conversationTranslationLanguagesLinked,
  ])

  useEffect(() => {
    setSelectedLanguagesAttribution(initialSelectedLanguagesAttribution ?? {})
  }, [initialSelectedLanguagesAttribution])

  useEffect(() => {
    selectedLanguagesRef.current = selectedLanguages
  }, [selectedLanguages])

  useEffect(() => {
    ownSelectedLanguagesRef.current = ownSelectedLanguages
  }, [ownSelectedLanguages])

  useEffect(() => {
    selectedLanguagesAttributionRef.current = selectedLanguagesAttribution
  }, [selectedLanguagesAttribution])

  useEffect(() => {
    speechLanguagesRef.current = speechLanguages
  }, [speechLanguages])

  useEffect(() => {
    if (!selectedLanguagesChangePendingRef.current) return

    selectedLanguagesChangePendingRef.current = false
    onSelectedLanguagesChange?.(ownSelectedLanguages)
  }, [onSelectedLanguagesChange, ownSelectedLanguages])

  useEffect(() => {
    if (!speechLanguagesChangePendingRef.current) return

    speechLanguagesChangePendingRef.current = false
    onSpeechLanguagesChange?.(speechLanguages)
  }, [onSpeechLanguagesChange, speechLanguages])

  useEffect(() => {
    if (typeof window === 'undefined') return

    const syncNativeRuntime = () => {
      if (!isNativeUiRuntimeSignalPresent()) return
      setIsNativeAppRuntime(true)
    }

    syncNativeRuntime()
    const nativeRuntimeTimerId = window.setTimeout(syncNativeRuntime, 0)
    const nativeRuntimeRetryTimerId = window.setTimeout(syncNativeRuntime, 250)

    const windowWithUpdate = window as NativeAppUpdateWindow
    const cachedDetail = parseNativeAppUpdateDetail(windowWithUpdate.__MINGLE_NATIVE_APP_UPDATE_STATUS)
    const nativeUpdateTimerId = window.setTimeout(() => {
      setNativeAppUpdate(cachedDetail || DEFAULT_NATIVE_APP_UPDATE_DETAIL)
    }, 0)

    const handleNativeAppUpdate = (event: Event) => {
      const detail = parseNativeAppUpdateDetail((event as CustomEvent<unknown>).detail)
      if (!detail) return
      setNativeAppUpdate(detail)
    }

    window.addEventListener(NATIVE_APP_UPDATE_EVENT, handleNativeAppUpdate as EventListener)
    return () => {
      window.clearTimeout(nativeRuntimeTimerId)
      window.clearTimeout(nativeRuntimeRetryTimerId)
      window.clearTimeout(nativeUpdateTimerId)
      window.removeEventListener(NATIVE_APP_UPDATE_EVENT, handleNativeAppUpdate as EventListener)
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return

    const viewport = window.visualViewport
    if (!viewport) return

    const syncKeyboardInset = () => {
      const nextInsetPx = resolveKeyboardViewportInsetPx(viewport)
      if (nextInsetPx > 120) setLastKeyboardHeightPx(nextInsetPx)
      setKeyboardViewportInsetPx((currentInsetPx) => resolveStableKeyboardViewportInsetPx(currentInsetPx, nextInsetPx))
    }

    syncKeyboardInset()
    viewport.addEventListener('resize', syncKeyboardInset)
    viewport.addEventListener('scroll', syncKeyboardInset)

    return () => {
      viewport.removeEventListener('resize', syncKeyboardInset)
      viewport.removeEventListener('scroll', syncKeyboardInset)
    }
  }, [])

  const syncNativeBottomBarClearance = useCallback(() => {
    if (typeof window === 'undefined') return
    if (!window.ReactNativeWebView?.postMessage) return

    const bottomBarNode = bottomBarRef.current
    if (!bottomBarNode) return

    const bottomBarRect = bottomBarNode.getBoundingClientRect()
    const nextClearancePx = resolveNativeBottomBarBannerClearancePx({
      bottomBarTopPx: bottomBarRect.top,
      viewportHeightPx: window.innerHeight,
      safeAreaInsetBottomPx: readSafeAreaInsetBottomPx(),
      visualViewportOffsetTopPx: window.visualViewport?.offsetTop ?? 0,
    })

    if (lastNativeBottomBarClearancePxRef.current === nextClearancePx) return
    lastNativeBottomBarClearancePxRef.current = nextClearancePx
    setNativeBottomBarClearancePx((current) => current === nextClearancePx ? current : nextClearancePx)

    const command: NativeSetBottomBarClearanceCommand = {
      type: 'native_set_bottom_bar_clearance',
      payload: { clearancePx: nextClearancePx },
    }
    window.ReactNativeWebView.postMessage(JSON.stringify(command))
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return

    const bottomBarNode = bottomBarRef.current
    if (!bottomBarNode) return

    let frameId = 0
    const requestSync = () => {
      if (frameId) {
        window.cancelAnimationFrame(frameId)
      }
      frameId = window.requestAnimationFrame(() => {
        frameId = 0
        syncNativeBottomBarClearance()
      })
    }

    requestSync()

    const resizeObserver = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          requestSync()
        })
    resizeObserver?.observe(bottomBarNode)

    window.addEventListener('resize', requestSync)
    const viewport = window.visualViewport
    viewport?.addEventListener('resize', requestSync)
    viewport?.addEventListener('scroll', requestSync)

    return () => {
      if (frameId) {
        window.cancelAnimationFrame(frameId)
      }
      resizeObserver?.disconnect()
      window.removeEventListener('resize', requestSync)
      viewport?.removeEventListener('resize', requestSync)
      viewport?.removeEventListener('scroll', requestSync)
    }
  }, [syncNativeBottomBarClearance])

  useEffect(() => {
    if (typeof window === 'undefined') return

    const frameId = window.requestAnimationFrame(() => {
      syncNativeBottomBarClearance()
    })
    const timeout180Id = window.setTimeout(() => {
      syncNativeBottomBarClearance()
    }, 180)
    const timeout360Id = window.setTimeout(() => {
      syncNativeBottomBarClearance()
    }, 360)

    return () => {
      window.cancelAnimationFrame(frameId)
      window.clearTimeout(timeout180Id)
      window.clearTimeout(timeout360Id)
    }
  }, [composerTextareaHeightPx, composerShown, keyboardViewportInsetPx, syncNativeBottomBarClearance])

  // The native bottom banner only moves when the web reports a new clearance.
  // While the keyboard is up, iOS can move the composer (textarea growing on
  // Enter, caret scroll-into-view) without any event we listen to, which left
  // the banner over the textarea until the keyboard was closed and reopened.
  // Re-measuring on a short interval while typing guarantees the banner
  // catches up; unchanged values are not re-sent.
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!composerShown || keyboardViewportInsetPx <= 0) return

    const intervalId = window.setInterval(() => {
      syncNativeBottomBarClearance()
    }, NATIVE_BOTTOM_BAR_CLEARANCE_KEYBOARD_POLL_MS)

    return () => {
      window.clearInterval(intervalId)
    }
  }, [composerShown, keyboardViewportInsetPx, syncNativeBottomBarClearance])

  useEffect(() => {
    if (!composerShown) {
      composerFocusRequestedRef.current = false
      return
    }
    if (!composerFocusRequestedRef.current) return

    const timerId = window.setTimeout(() => {
      const textarea = composerTextareaRef.current
      if (!textarea) return
      composerFocusRequestedRef.current = false
      if (textarea.value !== composerDraftRef.current) {
        textarea.value = composerDraftRef.current
      }
      syncComposerTextareaHeight(textarea)
      focusComposerTextarea()
    }, 40)

    return () => {
      window.clearTimeout(timerId)
    }
  }, [composerShown, focusComposerTextarea, syncComposerTextareaHeight])

  useEffect(() => {
    const textarea = composerTextareaRef.current
    if (!textarea) return
    if (textarea.value === composerDraftRef.current) return
    textarea.value = composerDraftRef.current
    syncComposerTextareaHeight(textarea)
  }, [composerDraftStorageKey, hasHydratedComposerDraft, syncComposerTextareaHeight])

  useLayoutEffect(() => {
    syncComposerTextareaHeight(composerTextareaRef.current)
  }, [composerShown, syncComposerTextareaHeight])

  useEffect(() => {
    if (composerShown) return
    setComposerTextareaHeightPx(COMPOSER_TEXTAREA_MIN_HEIGHT_PX)
  }, [composerShown])

  // Persist selected languages
  useEffect(() => {
    if (!hasHydratedLocalUiPreferences) return
    try {
      localStorage.setItem(LS_KEY_LANGUAGES, JSON.stringify(selectedLanguages))
    } catch { /* ignore */ }
  }, [hasHydratedLocalUiPreferences, selectedLanguages])

  useEffect(() => {
    if (!hasHydratedLocalUiPreferences) return
    try {
      localStorage.setItem(LS_KEY_SPEECH_LANGUAGES, JSON.stringify(speechLanguages))
    } catch { /* ignore */ }
  }, [hasHydratedLocalUiPreferences, speechLanguages])

  useEffect(() => {
    if (!hasHydratedLocalUiPreferences) return
    try {
      localStorage.setItem(LS_KEY_TRANSLATION_LANGUAGES_LINKED, translationLanguagesLinked ? '1' : '0')
    } catch { /* ignore */ }
  }, [hasHydratedLocalUiPreferences, translationLanguagesLinked])

  useEffect(() => {
    if (!hasHydratedLocalUiPreferences) return
    try {
      localStorage.setItem(LS_KEY_TEXT_SIZE_LEVEL, String(textSizeLevel))
    } catch { /* ignore */ }
  }, [hasHydratedLocalUiPreferences, textSizeLevel])

  useEffect(() => {
    if (!hasHydratedLocalUiPreferences) return
    try {
      if (adBannerPosition) {
        localStorage.setItem(LS_KEY_AD_BANNER_POSITION, adBannerPosition)
      } else {
        localStorage.removeItem(LS_KEY_AD_BANNER_POSITION)
      }
    } catch { /* ignore */ }
  }, [adBannerPosition, hasHydratedLocalUiPreferences])

  useEffect(() => {
    if (!hasHydratedLocalUiPreferences) return
    try {
      localStorage.setItem(LS_KEY_INPUT_MODE, isComposerOpen ? 'text' : 'voice')
    } catch { /* ignore */ }
  }, [hasHydratedLocalUiPreferences, isComposerOpen])

  useEffect(() => {
    if (!hasHydratedFeedbackDraft) return
    if (!feedbackMessage) {
      persistFeedbackDraft(null)
      return
    }

    persistFeedbackDraft({
      category: feedbackCategory,
      message: feedbackMessage,
      email: feedbackEmail,
      emailEdited: feedbackEmailEdited,
    })
  }, [feedbackCategory, feedbackEmail, feedbackEmailEdited, feedbackMessage, hasHydratedFeedbackDraft])

  const clearAccountPreferencesSyncTimer = useCallback(() => {
    if (accountPreferencesSyncTimerRef.current === null) return
    window.clearTimeout(accountPreferencesSyncTimerRef.current)
    accountPreferencesSyncTimerRef.current = null
  }, [])

  const clearAccountPreferencesSyncRetryTimer = useCallback((options?: { resetAttempt?: boolean }) => {
    if (accountPreferencesSyncRetryTimerRef.current !== null) {
      window.clearTimeout(accountPreferencesSyncRetryTimerRef.current)
      accountPreferencesSyncRetryTimerRef.current = null
    }
    if (options?.resetAttempt) {
      accountPreferencesSyncRetryAttemptRef.current = 0
    }
  }, [])

  useEffect(() => {
    // Hydrate from the server only on lifecycle inputs. Re-fetching on live local
    // preference changes would clobber in-progress edits with the last server snapshot.
    let cancelled = false
    clearAccountPreferencesSyncTimer()
    clearAccountPreferencesSyncRetryTimer({ resetAttempt: true })

    if (!enableAccountPreferencesSync) {
      initialAccountHydrationWithoutCacheRef.current = false
      accountPreferencesHydratedFromServerRef.current = false
      translationModelUserSelectedSinceHydrationStartRef.current = false
      ttsModelUserSelectedSinceHydrationStartRef.current = false
      accountPreferencesLastSyncedStateKeyRef.current = null
      setAccountPreferencesRequestedHydrationGeneration(0)
      setAccountPreferencesSuccessfulHydrationGeneration(0)
      setTranslationModelUserSelectedSinceHydrationStart(false)
      setTtsModelUserSelectedSinceHydrationStart(false)
      return () => {
        cancelled = true
      }
    }

    const hydrationGeneration = accountPreferencesHydrationGenerationRef.current + 1
    accountPreferencesHydrationGenerationRef.current = hydrationGeneration
    const hydrationStartedSavedAt = readCachedAccountPreferencesSnapshot(
      accountPreferencesCacheIdentity,
      isLegacySonioxSilenceSliderNamespace(clientApiNamespace),
    )?.savedAt ?? null
    initialAccountHydrationWithoutCacheRef.current = hydrationStartedSavedAt === null
    accountPreferencesHydratedFromServerRef.current = false
    translationModelUserSelectedSinceHydrationStartRef.current = false
    ttsModelUserSelectedSinceHydrationStartRef.current = false
    setAccountPreferencesRequestedHydrationGeneration(hydrationGeneration)
    setTranslationModelUserSelectedSinceHydrationStart(false)
    setTtsModelUserSelectedSinceHydrationStart(false)
    const sessionKey = resolveConversationSessionKey()
    const trackingUserId = getOrCreateTrackingUserId()

    void fetch(accountPreferencesApiPath, {
      method: 'GET',
      cache: 'no-store',
      headers: buildTrackingRequestHeaders({
        sessionKey,
        trackingUserId,
        nativeAppUpdate,
      }),
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`account_preferences_fetch_failed:${response.status}`)
        }
        return response.json() as Promise<AccountPreferencesResponse>
      })
      .then((body) => {
        if (cancelled) return
        // What the answer leaves out (the app's API keeps no input mode) stays as this phone has it.
        const devicePreferences = readCachedAccountPreferencesSnapshot(
          accountPreferencesCacheIdentity,
          isLegacySonioxSilenceSliderNamespace(clientApiNamespace),
        )?.preferences ?? { inputMode: persistedInputModeRef.current ?? undefined }
        const hydratedPreferences = keepDeviceAccountPreferences(
          buildHydratedAccountPreferences(
            body,
            isLegacySonioxSilenceSliderNamespace(clientApiNamespace),
          ),
          body,
          devicePreferences,
        )
        const snapshot = reconcileAccountPreferencesHydration({
          identity: accountPreferencesCacheIdentity,
          preferences: hydratedPreferences,
          startedSavedAt: hydrationStartedSavedAt,
          isLegacyNamespace: isLegacySonioxSilenceSliderNamespace(clientApiNamespace),
          preserveLocalTranslationModel: translationModelUserSelectedSinceHydrationStartRef.current,
          preserveLocalTtsModel: ttsModelUserSelectedSinceHydrationStartRef.current,
        })
        accountPreferencesPendingSyncRef.current = snapshot.pendingSync
        accountPreferencesLastSyncedStateKeyRef.current = snapshot.pendingSync
          ? null
          : serializeAccountPreferencesSyncState(snapshot.preferences)
        applySharedAccountPreferences(snapshot.preferences)
        accountPreferencesHydratedFromServerRef.current = true
        if (persistedInputModeRef.current === null) {
          composerFocusRequestedRef.current = false
          setIsComposerOpen(snapshot.preferences.inputMode === 'text')
        }
        setAccountPreferencesSuccessfulHydrationGeneration(hydrationGeneration)
        setAccountPreferencesHydratedGeneration(hydrationGeneration)
      })
      .catch(() => {
        if (cancelled) return
        accountPreferencesLastSyncedStateKeyRef.current =
          accountPreferencesPendingSyncRef.current
            ? null
            : serializeAccountPreferencesSyncState(latestAccountPreferencesRef.current)
        setAccountPreferencesHydratedGeneration(hydrationGeneration)
      })

    return () => {
      cancelled = true
    }
  }, [
    accountPreferencesApiPath,
    accountPreferencesCacheIdentity,
    applySharedAccountPreferences,
    clearAccountPreferencesSyncTimer,
    clearAccountPreferencesSyncRetryTimer,
    enableAccountPreferencesSync,
    nativeAppUpdate,
    resolveConversationSessionKey,
  ])

  const scheduleAccountPreferencesSyncRetry = useCallback(() => {
    if (!shouldRetryAccountPreferencesSync({
      allowSync: enableAccountPreferencesSync,
      pendingSync: accountPreferencesPendingSyncRef.current,
      mounted: accountPreferencesComponentMountedRef.current,
    })) {
      return
    }
    if (accountPreferencesSyncRetryTimerRef.current !== null) return

    accountPreferencesSyncRetryAttemptRef.current += 1
    const delayMs = resolveAccountPreferencesSyncRetryDelayMs(
      accountPreferencesSyncRetryAttemptRef.current,
    )
    accountPreferencesSyncRetryTimerRef.current = window.setTimeout(() => {
      accountPreferencesSyncRetryTimerRef.current = null
      if (!shouldRetryAccountPreferencesSync({
        allowSync: enableAccountPreferencesSync,
        pendingSync: accountPreferencesPendingSyncRef.current,
        mounted: accountPreferencesComponentMountedRef.current,
      })) {
        return
      }
      accountPreferencesSyncRunnerRef.current()
    }, delayMs)
  }, [enableAccountPreferencesSync])

  const syncAccountPreferences = useCallback(() => {
    if (!enableAccountPreferencesSync) return
    if (accountPreferencesSyncInFlightRef.current) {
      accountPreferencesSyncQueuedRef.current = true
      return
    }

    clearAccountPreferencesSyncRetryTimer()

    const syncPromise = flushCachedAccountPreferences({
      identity: accountPreferencesCacheIdentity,
      isLegacyNamespace: isLegacySonioxSilenceSliderNamespace(clientApiNamespace),
      send: async (currentPreferences) => {
        const response = await fetch(accountPreferencesApiPath, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...(accountPreferencesCacheIdentity.userId ? { [EXPECTED_ACCOUNT_HEADER]: accountPreferencesCacheIdentity.userId } : {}),
            ...buildTrackingRequestHeaders({
              sessionKey: resolveConversationSessionKey(),
              trackingUserId: getOrCreateTrackingUserId(),
              nativeAppUpdate,
            }),
          },
          body: JSON.stringify(buildAccountPreferencesPatchBody(currentPreferences, {
            includeTranslationModel: !initialAccountHydrationWithoutCacheRef.current
              || accountPreferencesHydratedFromServerRef.current
              || translationModelUserSelectedSinceHydrationStartRef.current,
            includeTtsModel: !initialAccountHydrationWithoutCacheRef.current
              || accountPreferencesHydratedFromServerRef.current
              || ttsModelUserSelectedSinceHydrationStartRef.current,
          })),
        })
        if (!response.ok) throw new Error(`account_preferences_patch_failed:${response.status}`)
      },
    })
      .then(() => {
        clearAccountPreferencesSyncRetryTimer({ resetAttempt: true })
        accountPreferencesSyncQueuedRef.current = false
      })
      .catch(() => {
        // Keep the local-first state durable and retry even if the user does
        // not make another settings edit before connectivity recovers.
        scheduleAccountPreferencesSyncRetry()
      })
      .finally(() => {
        accountPreferencesSyncInFlightRef.current = null
        if (
          !accountPreferencesComponentMountedRef.current
          || !accountPreferencesSyncQueuedRef.current
        ) {
          return
        }
        accountPreferencesSyncQueuedRef.current = false
        accountPreferencesSyncRunnerRef.current()
      })
    accountPreferencesSyncInFlightRef.current = syncPromise
  }, [accountPreferencesApiPath, accountPreferencesCacheIdentity, clearAccountPreferencesSyncRetryTimer, enableAccountPreferencesSync, nativeAppUpdate, resolveConversationSessionKey, scheduleAccountPreferencesSyncRetry])
  accountPreferencesSyncRunnerRef.current = syncAccountPreferences

  useEffect(() => {
    if (!enableAccountPreferencesSync) return

    const retryPendingSync = () => {
      if (!shouldRetryAccountPreferencesSync({
        allowSync: enableAccountPreferencesSync,
        pendingSync: accountPreferencesPendingSyncRef.current,
        mounted: accountPreferencesComponentMountedRef.current,
      })) {
        return
      }
      clearAccountPreferencesSyncRetryTimer({ resetAttempt: true })
      accountPreferencesSyncRunnerRef.current()
    }
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') retryPendingSync()
    }

    window.addEventListener('online', retryPendingSync)
    window.addEventListener('focus', retryPendingSync)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      window.removeEventListener('online', retryPendingSync)
      window.removeEventListener('focus', retryPendingSync)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [clearAccountPreferencesSyncRetryTimer, enableAccountPreferencesSync])

  useEffect(() => () => {
    clearAccountPreferencesSyncTimer()
    clearAccountPreferencesSyncRetryTimer({ resetAttempt: true })
  }, [clearAccountPreferencesSyncRetryTimer, clearAccountPreferencesSyncTimer])

  const syncAccountPreferencesOverride = useCallback((nextPreferences: LivePhoneDemoAccountPreferences) => {
    latestAccountPreferencesRef.current = nextPreferences
    syncAccountPreferences()
  }, [syncAccountPreferences])

  const clearFeedbackSubmitState = useCallback(() => {
    setFeedbackSubmitError(null)
    setFeedbackSubmitSuccess(false)
  }, [])

  const loadFeedbackThreads = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setIsFeedbackHistoryLoading(true)
    }
    setFeedbackHistoryError(null)

    try {
      const sessionKey = resolveConversationSessionKey()
      const trackingUserId = getOrCreateTrackingUserId()
      const response = await fetch(FEEDBACK_API_PATH, {
        method: 'GET',
        cache: 'no-store',
        headers: buildTrackingRequestHeaders({
          sessionKey,
          trackingUserId,
          nativeAppUpdate,
        }),
      })

      if (!response.ok) {
        throw new Error(`feedback_history_fetch_failed:${response.status}`)
      }

      const body = await response.json() as FeedbackHistoryResponse
      setFeedbackThreads(Array.isArray(body.threads) ? body.threads : [])
      feedbackHistoryLoadedRef.current = true
    } catch {
      setFeedbackHistoryError(feedbackCopy.historyErrorMessage)
    } finally {
      setIsFeedbackHistoryLoading(false)
    }
  }, [feedbackCopy.historyErrorMessage, nativeAppUpdate, resolveConversationSessionKey])

  const handleFeedbackSubmit = useCallback(async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const nextFeedbackMessage = feedbackMessage.trim()
    const nextFeedbackEmail = feedbackEmail.trim()

    if (nextFeedbackMessage.length < FEEDBACK_MIN_MESSAGE_LENGTH) {
      setFeedbackSubmitSuccess(false)
      setFeedbackSubmitError(feedbackCopy.messageTooShortMessage)
      return
    }

    if (nextFeedbackEmail && !isValidFeedbackEmailAddress(nextFeedbackEmail)) {
      setFeedbackSubmitSuccess(false)
      setFeedbackSubmitError(feedbackCopy.invalidEmailMessage)
      return
    }

    setIsSubmittingFeedback(true)
    setFeedbackSubmitError(null)
    setFeedbackSubmitSuccess(false)

    try {
      const sessionKey = resolveConversationSessionKey()
      const trackingUserId = getOrCreateTrackingUserId()
      const response = await fetch(FEEDBACK_API_PATH, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildTrackingRequestHeaders({
            sessionKey,
            trackingUserId,
            nativeAppUpdate,
          }),
        },
        body: JSON.stringify({
          category: feedbackCategory,
          message: nextFeedbackMessage,
          contactEmail: nextFeedbackEmail || undefined,
          locale: uiLocale,
          pathname: typeof window === 'undefined' ? null : window.location.pathname,
        }),
      })

      if (!response.ok) {
        const responseBody = await response.json().catch(() => null) as { error?: unknown } | null
        const errorCode = parseFeedbackSubmitErrorCode(responseBody?.error)

        if (errorCode === 'message_too_short') {
          setFeedbackSubmitError(feedbackCopy.messageTooShortMessage)
          setFeedbackSubmitSuccess(false)
          return
        }

        if (errorCode === 'invalid_contact_email') {
          setFeedbackSubmitError(feedbackCopy.invalidEmailMessage)
          setFeedbackSubmitSuccess(false)
          return
        }

        throw new Error(`feedback_submit_failed:${response.status}`)
      }

      setFeedbackMessage('')
      persistFeedbackDraft(null)
      setFeedbackSubmitSuccess(true)
      await loadFeedbackThreads({ silent: true })
    } catch {
      setFeedbackSubmitError(feedbackCopy.errorMessage)
      setFeedbackSubmitSuccess(false)
    } finally {
      setIsSubmittingFeedback(false)
    }
  }, [feedbackCategory, feedbackCopy.errorMessage, feedbackCopy.invalidEmailMessage, feedbackCopy.messageTooShortMessage, feedbackEmail, feedbackMessage, loadFeedbackThreads, nativeAppUpdate, resolveConversationSessionKey, uiLocale])

  const applyMenuNavigationDepth = useCallback((
    nextDepth: number,
    options?: {
      screenTransitionMode?: LivePhoneDemoMenuTransitionMode
      screen?: LivePhoneDemoMenuScreen
    },
  ) => {
    const previousDepth = menuHistoryDepthRef.current
    const boundedDepth = Math.max(0, Math.min(3, nextDepth))
    const nextScreenTransitionMode = options?.screenTransitionMode ?? 'animate'
    const nextScreen = resolveMenuScreenForDepth(boundedDepth, options?.screen)
    const nextDirection: LivePhoneDemoMenuScreenDirection = boundedDepth < previousDepth ? 'back' : 'forward'
    menuHistoryDepthRef.current = boundedDepth
    setTextSizeMenuOpen(false)
    setTranslationModelMenuOpen(false)
    setTtsModelMenuOpen(false)
    setBubbleDisplayModeMenuOpen(false)
    setMenuScreenTransitionMode(nextScreenTransitionMode)
    setMenuScreenDirection(nextDirection)

    if (boundedDepth === 0) {
      menuHistorySkippedDepthRef.current = 0
      setDeleteAccountDialogOpen(false)
      setDeleteConversationDialogOpen(false)
      setMenuScreen('root')
      setMenuOpen(false)
      return
    }

    setMenuOpen(true)
    setMenuScreen(nextScreen)
  }, [])

  const pushMenuHistoryEntry = useCallback((
    nextDepth: number,
    screen: LivePhoneDemoMenuScreen = 'root',
    options?: {
      screenTransitionMode?: LivePhoneDemoMenuTransitionMode
    },
  ) => {
    applyMenuNavigationDepth(nextDepth, {
      screenTransitionMode: options?.screenTransitionMode ?? 'animate',
      screen,
    })
    if (typeof window === 'undefined') return
    menuHistoryTargetDepthRef.current = null
    window.history.pushState(buildMenuHistoryState(nextDepth, screen), '')
  }, [applyMenuNavigationDepth])

  const closeMenuPanel = useCallback(() => {
    menuHistoryTargetDepthRef.current = null
    applyMenuNavigationDepth(0, {
      screenTransitionMode: 'animate',
    })
  }, [applyMenuNavigationDepth])

  const requestMenuBackStep = useCallback(() => {
    const steppedDepth = Math.max(0, menuHistoryDepthRef.current - 1)
    const nextDepth = steppedDepth <= menuHistorySkippedDepthRef.current ? 0 : steppedDepth
    if (typeof window === 'undefined' || menuHistoryDepthRef.current <= 0) {
      applyMenuNavigationDepth(nextDepth)
      return
    }
    menuHistoryTargetDepthRef.current = nextDepth
    window.history.back()
  }, [applyMenuNavigationDepth])

  const requestCloseMenuPanel = useCallback(() => {
    const currentDepth = menuHistoryDepthRef.current
    if (typeof window === 'undefined' || currentDepth <= 0) {
      applyMenuNavigationDepth(0)
      return
    }
    menuHistoryTargetDepthRef.current = 0
    window.history.go(-Math.max(1, currentDepth - menuHistorySkippedDepthRef.current))
  }, [applyMenuNavigationDepth])

  const resetNavigationOverlays = useCallback(async () => {
    closeLanguageSelector({ syncHistory: 'replace' })
    setRenameConversationDialogOpen(false)
    setRenameConversationValue(conversationTitle ?? '')

    const currentDepth = menuHistoryDepthRef.current
    if (typeof window === 'undefined' || currentDepth <= 0) {
      menuHistoryTargetDepthRef.current = null
      applyMenuNavigationDepth(0, { screenTransitionMode: 'instant' })
      return
    }

    await new Promise<void>((resolve) => {
      let settled = false
      let timeoutId: number | null = null
      let frameId: number | null = null

      const scheduleFrame = (callback: () => void) => (
        typeof window.requestAnimationFrame === 'function'
          ? window.requestAnimationFrame(callback)
          : window.setTimeout(callback, 0)
      )

      const cancelFrame = (id: number) => {
        if (typeof window.cancelAnimationFrame === 'function') {
          window.cancelAnimationFrame(id)
        } else {
          window.clearTimeout(id)
        }
      }

      const finish = () => {
        if (settled) return
        settled = true
        if (timeoutId !== null) window.clearTimeout(timeoutId)
        if (frameId !== null) cancelFrame(frameId)
        resolve()
      }

      const checkSettled = () => {
        frameId = null
        if (settled) return
        if (menuHistoryDepthRef.current <= 0) {
          finish()
          return
        }
        frameId = scheduleFrame(checkSettled)
      }

      timeoutId = window.setTimeout(() => {
        // History navigation should normally settle through the menu popstate
        // handler. Keep the transition from hanging forever if a restricted
        // WebView drops the event, while still leaving the browser target at
        // the requested depth.
        menuHistoryTargetDepthRef.current = null
        const currentState = window.history.state
        if (currentState && typeof currentState === 'object' && !Array.isArray(currentState)) {
          const nextState = { ...(currentState as Record<string, unknown>) }
          delete nextState[MENU_HISTORY_STATE_KEY]
          delete nextState[MENU_HISTORY_SCREEN_STATE_KEY]
          window.history.replaceState(nextState, '', window.location.href)
        }
        applyMenuNavigationDepth(0, { screenTransitionMode: 'instant' })
        finish()
      }, 2000)

      requestCloseMenuPanel()
      checkSettled()
    })
  }, [applyMenuNavigationDepth, closeLanguageSelector, conversationTitle, requestCloseMenuPanel])

  const handleMenuSurfaceRequestClose = useCallback(() => {
    if (langSelectorOpen) {
      closeLanguageSelector({ syncHistory: 'back' })
      return false
    }

    if (renameConversationDialogOpen) {
      if (!isRenamingConversation) {
        setRenameConversationDialogOpen(false)
        setRenameConversationValue(conversationTitle ?? '')
      }
      return false
    }

    if (deleteConversationDialogOpen) {
      if (!isDeletingConversation) {
        setDeleteConversationDialogOpen(false)
      }
      return false
    }

    if (textSizeMenuOpen) {
      setTextSizeMenuOpen(false)
      return false
    }

    if (translationModelMenuOpen) {
      setTranslationModelMenuOpen(false)
      return false
    }

    if (ttsModelMenuOpen) {
      setTtsModelMenuOpen(false)
      return false
    }

    if (bubbleDisplayModeMenuOpen) {
      setBubbleDisplayModeMenuOpen(false)
      return false
    }

    // The menu depth is the source of truth for nested menu history. Consume
    // exactly one entry before allowing the room surface to close.
    if (menuHistoryDepthRef.current > 0) {
      requestMenuBackStep()
      return false
    }

    // Recover gracefully if a stale render says the menu is open while its
    // history depth has already been reset.
    if (menuOpen) {
      closeMenuPanel()
      return false
    }

    return true
  }, [bubbleDisplayModeMenuOpen, closeLanguageSelector, closeMenuPanel, conversationTitle, deleteConversationDialogOpen, isDeletingConversation, isRenamingConversation, langSelectorOpen, menuOpen, renameConversationDialogOpen, requestMenuBackStep, textSizeMenuOpen, translationModelMenuOpen, ttsModelMenuOpen])

  const requestCloseTopmostOverlay = useCallback(() => (
    !handleMenuSurfaceRequestClose()
  ), [handleMenuSurfaceRequestClose])

  const handleLanguageSelectorButtonPress = useCallback(() => {
    closeMenuPanel()
    openLanguageSelector()
  }, [closeMenuPanel, openLanguageSelector])

  const handleDebugWebViewRemountMenuItemPress = useCallback(() => {
    if (!isNativeApp()) return

    if (conversationId) {
      rememberNativeRemountRestoreConversation(conversationId)
    }
    postNativeQaCommand({
      type: 'native_remount_webview',
      payload: {
        url: buildNativeRemountRestoreUrl(window.location.href, conversationId),
      },
    } satisfies NativeRemountWebViewCommand)
  }, [conversationId])

  const handleMenuButtonPress = useCallback(() => {
    closeLanguageSelector({ syncHistory: 'replace' })

    if (menuOpen) {
      requestCloseMenuPanel()
      return
    }

    clearFeedbackSubmitState()
    setFeedbackTab('compose')
    pushMenuHistoryEntry(1)
  }, [clearFeedbackSubmitState, closeLanguageSelector, menuOpen, pushMenuHistoryEntry, requestCloseMenuPanel])

  const handleFeedbackMenuItemPress = useCallback(() => {
    if (!menuOpen || menuScreen === 'feedback') return
    clearFeedbackSubmitState()
    setFeedbackTab('compose')
    pushMenuHistoryEntry(2, 'feedback')
  }, [clearFeedbackSubmitState, menuOpen, menuScreen, pushMenuHistoryEntry])

  const handleExportConversationMenuItemPress = useCallback(async () => {
    if (!conversationId || isExportingConversation) return
    setIsExportingConversation(true)
    const toastId = toast.loading(conversationExportCopy.preparingToast)
    const isNativeAppRuntimeNow = isNativeApp()
    try {
      const exported = await fetchConversationExport({
        conversationId,
        locale: uiLocale,
        displayLanguage: resolvedDefaultDisplayLanguage,
      })
      const delivery = await shareConversationExport(exported, { isNativeApp: isNativeAppRuntimeNow })
      if (delivery === 'needs_gesture') {
        // The tap was spent on the fetch; the share sheet needs a new one.
        toast.success(conversationExportCopy.readyToast, {
          id: toastId,
          duration: 15_000,
          action: {
            label: conversationExportCopy.shareActionLabel,
            onClick: () => {
              void shareConversationExport(exported, { isNativeApp: isNativeAppRuntimeNow }).then((retried) => {
                if (retried === 'copied') toast.success(conversationExportCopy.copiedToast)
                else if (retried === 'failed') toast.error(conversationExportCopy.errorToast)
              })
            },
          },
        })
      } else if (delivery === 'copied') {
        toast.success(conversationExportCopy.copiedToast, { id: toastId })
      } else if (delivery === 'failed') {
        toast.error(conversationExportCopy.errorToast, { id: toastId })
      } else {
        toast.dismiss(toastId)
      }
    } catch {
      toast.error(conversationExportCopy.errorToast, { id: toastId })
    } finally {
      setIsExportingConversation(false)
    }
  }, [conversationExportCopy, conversationId, isExportingConversation, resolvedDefaultDisplayLanguage, uiLocale])

  const handleConversationManagementMenuItemPress = useCallback(() => {
    if (!menuOpen || menuScreen === 'conversation-management') return
    pushMenuHistoryEntry(2, 'conversation-management')
  }, [menuOpen, menuScreen, pushMenuHistoryEntry])

  // Header shortcut (KakaoTalk-style): the participants list in one tap,
  // without going through the menu root.
  const handleParticipantsHeaderPress = useCallback(() => {
    closeLanguageSelector({ syncHistory: 'replace' })
    if (menuOpen) return
    menuHistorySkippedDepthRef.current = 1
    pushMenuHistoryEntry(2, 'participants')
  }, [closeLanguageSelector, menuOpen, pushMenuHistoryEntry])

  const handleParticipantsMenuItemPress = useCallback(() => {
    if (!menuOpen || menuScreen === 'participants') return
    pushMenuHistoryEntry(2, 'participants')
  }, [menuOpen, menuScreen, pushMenuHistoryEntry])

  // The invite picker used to be a separate route (openInviteMembers pushing
  // to /conversations/add-members), which meant returning from it always
  // remounted this whole room fresh — see readInitialMenuHistoryDepth's doc
  // comment for the flash/loading-screen fallout that caused. Making it one
  // more depth-3 screen under 'participants' means opening and closing it is
  // just another pushMenuHistoryEntry/requestMenuBackStep pair, exactly like
  // feedback/conversation-management/display-language already work: no route
  // change, no remount, no network round trip either way.
  const handleInviteFromParticipantsPanel = useCallback(() => {
    if (!menuOpen || menuScreen !== 'participants') return
    pushMenuHistoryEntry(3, 'invite')
  }, [menuOpen, menuScreen, pushMenuHistoryEntry])

  const handleDefaultDisplayLanguageMenuItemPress = useCallback(() => {
    if (!menuOpen || menuScreen === 'display-language' || !conversationId) return
    // Opened from the voice settings page, it sits one level deeper, so back returns there.
    pushMenuHistoryEntry(menuScreen === 'voice-settings' ? 3 : 2, 'display-language')
  }, [conversationId, menuOpen, menuScreen, pushMenuHistoryEntry])

  const handleVoiceSettingsMenuItemPress = useCallback(() => {
    if (!menuOpen || menuScreen !== 'root') return
    pushMenuHistoryEntry(2, 'voice-settings')
  }, [menuOpen, menuScreen, pushMenuHistoryEntry])

  const handleInviteFromMenuRoot = useCallback(() => {
    if (!menuOpen || menuScreen !== 'root') return
    pushMenuHistoryEntry(2, 'invite')
  }, [menuOpen, menuScreen, pushMenuHistoryEntry])

  const handleMessageSearchMenuItemPress = useCallback(() => {
    if (!menuOpen || menuScreen !== 'root') return
    pushMenuHistoryEntry(2, 'message-search')
  }, [menuOpen, menuScreen, pushMenuHistoryEntry])

  // The "+" on an empty seat of the voice talk (owner, 2026-12-30): the same
  // friend picker in one tap; back goes to the room, not to the menu.
  const handleInviteFromVoiceSeat = useCallback(() => {
    closeLanguageSelector({ syncHistory: 'replace' })
    if (menuOpen) return
    menuHistorySkippedDepthRef.current = 1
    pushMenuHistoryEntry(2, 'invite')
  }, [closeLanguageSelector, menuOpen, pushMenuHistoryEntry])

  // The room's Hash Rush page, and its rankings and how-to pages over it.
  const handleHashRushPageOpen = useCallback(() => {
    if (!menuOpen || menuScreen === 'hash-rush' || !conversationId) return
    pushMenuHistoryEntry(2, 'hash-rush')
  }, [conversationId, menuOpen, menuScreen, pushMenuHistoryEntry])
  const handleHashRushRankingOpen = useCallback(() => {
    if (!menuOpen || menuScreen !== 'hash-rush') return
    pushMenuHistoryEntry(3, 'hash-rush-ranking')
  }, [menuOpen, menuScreen, pushMenuHistoryEntry])
  // Somebody else's listed game, joined from the room list: played in this
  // room's game layer with a ticket for that room, no chat room behind it.
  const [hashRushPublicRoom, setHashRushPublicRoom] = useState<string | null>(null)
  const handleHashRushPublicJoin = useCallback((room: string) => {
    if (hashRushGameActive) return
    requestCloseMenuPanel()
    setHashRushPublicRoom(room)
  }, [hashRushGameActive, requestCloseMenuPanel])
  const handleHashRushRoomsOpen = useCallback(() => {
    if (!menuOpen || menuScreen !== 'hash-rush') return
    pushMenuHistoryEntry(3, 'hash-rush-rooms')
  }, [menuOpen, menuScreen, pushMenuHistoryEntry])
  const handleHashRushHowToOpen = useCallback(() => {
    if (!menuOpen || menuScreen !== 'hash-rush') return
    pushMenuHistoryEntry(3, 'hash-rush-howto')
  }, [menuOpen, menuScreen, pushMenuHistoryEntry])

  const handleDefaultDisplayLanguageSelect = useCallback((nextLanguage: string) => {
    const normalizedLanguage = canonicalizeSttLanguageCode(nextLanguage)
    if (!normalizedLanguage || !normalizedDisplayLanguageOptions.includes(normalizedLanguage)) return

    setDefaultDisplayLanguage(normalizedLanguage)
    onDefaultDisplayLanguageChange?.(normalizedLanguage)
  }, [normalizedDisplayLanguageOptions, onDefaultDisplayLanguageChange])

  const handleDeleteConversationMenuItemPress = useCallback(() => {
    setDeleteConversationDialogOpen(true)
  }, [])

  const handleTextSizeLevelSelect = useCallback((nextTextSizeLevel: number) => {
    setTextSizeMenuOpen(false)
    if (latestAccountPreferencesRef.current.textSizeLevel === nextTextSizeLevel) return
    const nextPreferences = commitLocalAccountPreferences({
      ...latestAccountPreferencesRef.current,
      textSizeLevel: nextTextSizeLevel,
    })
    setTextSizeLevel(nextTextSizeLevel)
    clearAccountPreferencesSyncTimer()
    syncAccountPreferencesOverride(nextPreferences)
  }, [clearAccountPreferencesSyncTimer, commitLocalAccountPreferences, syncAccountPreferencesOverride])

  const handleTranslationModelSelect = useCallback((nextTranslationModel: UserSelectableTranslationModel) => {
    setTranslationModelMenuOpen(false)
    setTranslationModelUserSelectedSinceHydrationStart(true)
    translationModelUserSelectedSinceHydrationStartRef.current = true
    const wasAlreadySelected = latestAccountPreferencesRef.current.translationModel === nextTranslationModel
    const nextPreferences = commitLocalAccountPreferences({
      ...latestAccountPreferencesRef.current,
      translationModel: nextTranslationModel,
    })
    if (wasAlreadySelected && initialAccountHydrationWithoutCacheRef.current && !accountPreferencesHydratedFromServerRef.current) {
      writeCachedAccountPreferences(accountPreferencesCacheIdentity, nextPreferences, { pendingSync: true })
      accountPreferencesPendingSyncRef.current = true
    }
    setTranslationModel(nextTranslationModel)
    clearAccountPreferencesSyncTimer()
    syncAccountPreferencesOverride(nextPreferences)
  }, [accountPreferencesCacheIdentity, clearAccountPreferencesSyncTimer, commitLocalAccountPreferences, syncAccountPreferencesOverride])

  // Mirrors handleTranslationModelSelect. Called by the TTS model row in the settings menu.
  // Any tap is an explicit choice, including the option shown as the default:
  // null -> value counts as a change, so it is cached with pendingSync and PATCHed.
  const handleTtsModelSelect = useCallback((nextTtsModel: UserSelectableTtsModel) => {
    setTtsModelMenuOpen(false)
    setTtsModelUserSelectedSinceHydrationStart(true)
    ttsModelUserSelectedSinceHydrationStartRef.current = true
    const wasAlreadySelected = latestAccountPreferencesRef.current.ttsModel === nextTtsModel
    const nextPreferences = commitLocalAccountPreferences({
      ...latestAccountPreferencesRef.current,
      ttsModel: nextTtsModel,
    })
    if (wasAlreadySelected && initialAccountHydrationWithoutCacheRef.current && !accountPreferencesHydratedFromServerRef.current) {
      writeCachedAccountPreferences(accountPreferencesCacheIdentity, nextPreferences, { pendingSync: true })
      accountPreferencesPendingSyncRef.current = true
    }
    setTtsModel(nextTtsModel)
    clearAccountPreferencesSyncTimer()
    syncAccountPreferencesOverride(nextPreferences)
  }, [accountPreferencesCacheIdentity, clearAccountPreferencesSyncTimer, commitLocalAccountPreferences, syncAccountPreferencesOverride])

  const handleBubbleDisplayModeSelect = useCallback((nextBubbleDisplayMode: LivePhoneDemoBubbleDisplayMode) => {
    setBubbleDisplayModeMenuOpen(false)
    if (latestAccountPreferencesRef.current.bubbleDisplayMode === nextBubbleDisplayMode) return
    const nextPreferences = commitLocalAccountPreferences({
      ...latestAccountPreferencesRef.current,
      bubbleDisplayMode: nextBubbleDisplayMode,
    })
    setBubbleDisplayMode(nextBubbleDisplayMode)
    clearAccountPreferencesSyncTimer()
    syncAccountPreferencesOverride(nextPreferences)
  }, [clearAccountPreferencesSyncTimer, commitLocalAccountPreferences, syncAccountPreferencesOverride])


  useEffect(() => {
    if (isVisible) return

    const timerId = window.setTimeout(() => {
      closeLanguageSelector({ syncHistory: 'replace' })
      closeMenuPanel()
    }, 0)

    return () => {
      window.clearTimeout(timerId)
    }
  }, [closeLanguageSelector, closeMenuPanel, isVisible])

  // Leaving the room (back to the list, or another room on top) ends the game
  // here; lowering the game inside the room does not.
  useEffect(() => {
    if (isVisible) return
    setHashRushGameOpen(false)
    setHashRushGameActive(false)
    setHashRushGameChatMode(null)
  }, [isVisible])

  useEffect(() => {
    if (!enableNativeBannerBridge || !isVisible) return
    if (!isNativeApp()) return

    if (isNativeMenuOverlayVisible) {
      requestNativeBannerZone('hidden')
      return
    }

    const timerId = window.setTimeout(() => {
      requestNativeBannerZone('conversation')
    }, 280)

    return () => {
      window.clearTimeout(timerId)
    }
  }, [enableNativeBannerBridge, isNativeMenuOverlayVisible, isVisible])

  useEffect(() => {
    if (!enableNativeBannerBridge || !isVisible) return
    if (!isNativeApp()) return

    const command: NativeUiOverlayStateCommand = {
      type: 'native_ui_overlay_state',
      payload: { menuOpen: isNativeMenuOverlayVisible },
    }

    try {
      window.ReactNativeWebView?.postMessage(JSON.stringify(command))
    } catch {
      // Ignore bridge errors and leave the native banner state unchanged.
    }
  }, [enableNativeBannerBridge, isNativeMenuOverlayVisible, isVisible])

  useEffect(() => {
    if (!isNativeApp()) return

    return () => {
      try {
        window.ReactNativeWebView?.postMessage(JSON.stringify({
          type: 'native_ui_overlay_state',
          payload: { menuOpen: false },
        } satisfies NativeUiOverlayStateCommand))
      } catch {
        // Ignore bridge errors during teardown.
      }
    }
  }, [enableNativeBannerBridge, isVisible])

  useEffect(() => {
    if (!enableNativeBannerBridge || !isVisible) return
    if (!isNativeApp()) return

    const nextBannerPosition = sessionAdBannerPositionOverride
      || nativeBannerPositionFromQuery
      || adBannerPosition
    if (!nextBannerPosition) return
    const command: NativeSetAdBannerPositionCommand = {
      type: 'native_set_ad_banner_position',
      payload: { position: nextBannerPosition },
    }

    try {
      window.ReactNativeWebView?.postMessage(JSON.stringify(command))
    } catch {
      // Ignore bridge errors and leave the native banner position unchanged.
    }
  }, [adBannerPosition, enableNativeBannerBridge, isVisible, nativeBannerPositionFromQuery, sessionAdBannerPositionOverride])

  useEffect(() => {
    if (!shouldScheduleAccountPreferencesSync({
      allowSync: enableAccountPreferencesSync,
      hydratedGeneration: accountPreferencesHydratedGeneration,
      requestedHydrationGeneration: accountPreferencesHydrationGenerationRef.current,
      currentPreferences: latestAccountPreferences,
      lastSyncedStateKey: accountPreferencesLastSyncedStateKeyRef.current,
    })) {
      return
    }

    clearAccountPreferencesSyncTimer()
    accountPreferencesSyncTimerRef.current = window.setTimeout(() => {
      accountPreferencesSyncTimerRef.current = null
      syncAccountPreferences()
    }, ACCOUNT_PREFERENCES_SYNC_DEBOUNCE_MS)

    return clearAccountPreferencesSyncTimer
  }, [accountPreferencesHydratedGeneration, clearAccountPreferencesSyncTimer, enableAccountPreferencesSync, latestAccountPreferences, syncAccountPreferences])

  useEffect(() => {
    // Temporary (see src/lib/ui-diagnostics.ts): what the room menu looked like to JS around a
    // back navigation, and whether its panel is still on screen 600 ms later.
    // Also a back with the menu closed (it may leave the room): the one-swipe
    // "menu page straight to the conversation list" case happens there.
    const reportMenuPopStateDiagnostic = (depthBefore: number, requestedDepth: number | null) => {
      const stateBefore = window.history.state as Record<string, unknown> | null
      const edgeSwipeSuppressed = isNativeEdgeSwipeSuppressed()
      const historyLength = window.history.length
      const conversationRoute = stateBefore && typeof stateBefore === 'object'
        ? stateBefore[CONVERSATION_HISTORY_ROUTE_STATE_KEY] ?? null
        : null
      window.setTimeout(() => {
        const panel = document.querySelector('[data-qa="live-demo-menu-panel"]')
        const rect = panel?.getBoundingClientRect()
        reportUiDiagnostic('room_menu_popstate', {
          depthBefore,
          requestedDepth,
          stateDepth: stateBefore && typeof stateBefore === 'object' ? stateBefore[MENU_HISTORY_STATE_KEY] ?? null : null,
          depthAfter: menuHistoryDepthRef.current,
          isNativeIosApp: isNativeIosAppRuntime(),
          edgeSwipeSuppressed,
          historyLength,
          conversationRoute,
          settleState: menuIosHistorySettleRef.current,
          panelInDom: Boolean(panel),
          panelRect: rect ? [Math.round(rect.left), Math.round(rect.top), Math.round(rect.width), Math.round(rect.height)] : null,
        })
      }, 600)
    }

    const handlePopState = (event: PopStateEvent) => {
      reportMenuPopStateDiagnostic(menuHistoryDepthRef.current, menuHistoryTargetDepthRef.current)
      const requestedDepth = menuHistoryTargetDepthRef.current
      menuHistoryTargetDepthRef.current = null
      const currentHistoryState = typeof window === 'undefined' ? null : window.history.state
      const state = (
        currentHistoryState && typeof currentHistoryState === 'object'
          ? currentHistoryState
          : event.state
      ) as Record<string, unknown> | null
      const hasMenuDepthState = Boolean(
        state
        && typeof state[MENU_HISTORY_STATE_KEY] === 'number'
      )
      const nextStateDepth = hasMenuDepthState
        ? Math.max(0, Math.min(3, Number(state?.[MENU_HISTORY_STATE_KEY])))
        : 0
      const nextStateScreen = (
        state
        && typeof state === 'object'
        && isLivePhoneDemoMenuScreen((state as Record<string, unknown>)[MENU_HISTORY_SCREEN_STATE_KEY])
      )
        ? (state as Record<string, unknown>)[MENU_HISTORY_SCREEN_STATE_KEY] as LivePhoneDemoMenuScreen
        : undefined
      const isNativeIosHistoryGesture = requestedDepth === null && isNativeIosAppRuntime()
      const settleState = menuIosHistorySettleRef.current
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()

      if (settleState && nowMs > settleState.expiresAt) {
        menuIosHistorySettleRef.current = null
      }
      const activeSettleState = menuIosHistorySettleRef.current

      if (requestedDepth !== null) {
        menuIosHistorySettleRef.current = null
        applyMenuNavigationDepth(requestedDepth, {
          screenTransitionMode: 'animate',
          screen: nextStateScreen,
        })
        return
      }

      if (menuHistoryDepthRef.current <= 0 && nextStateDepth <= 0) return
      const nextDepth = nextStateDepth
      const shouldIgnoreSettlingReplay = (
        isNativeIosHistoryGesture
        && activeSettleState !== null
        && nowMs <= activeSettleState.expiresAt
        && activeSettleState.depth !== nextDepth
        && (activeSettleState.depth === 0 || nextDepth === 0)
      )

      if (shouldIgnoreSettlingReplay) {
        // iOS already moved history, but we're treating this as a delayed replay.
        // Correct browser history to match the settled JS state so they stay in sync.
        const correctionDelta = activeSettleState!.depth - nextDepth
        if (correctionDelta !== 0) {
          menuHistoryTargetDepthRef.current = activeSettleState!.depth
          window.history.go(correctionDelta)
        }
        return
      }

      applyMenuNavigationDepth(nextDepth, {
        screenTransitionMode: isNativeIosHistoryGesture ? 'instant' : 'animate',
        screen: nextStateScreen,
      })

      if (isNativeIosHistoryGesture) {
        menuIosHistorySettleRef.current = {
          depth: nextDepth,
          expiresAt: nowMs + MENU_IOS_HISTORY_SETTLE_WINDOW_MS,
        }
        return
      }

      menuIosHistorySettleRef.current = null
    }

    window.addEventListener('popstate', handlePopState)
    return () => {
      window.removeEventListener('popstate', handlePopState)
    }
  }, [applyMenuNavigationDepth])

  useEffect(() => {
    if (!menuOpen) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      if (renameConversationDialogOpen) {
        if (!isRenamingConversation) {
          setRenameConversationDialogOpen(false)
          setRenameConversationValue(conversationTitle ?? '')
        }
        return
      }
      if (deleteConversationDialogOpen) {
        if (!isDeletingConversation) {
          setDeleteConversationDialogOpen(false)
        }
        return
      }
      if (textSizeMenuOpen) {
        setTextSizeMenuOpen(false)
        try {
          textSizeButtonRef.current?.focus({ preventScroll: true })
        } catch {
          textSizeButtonRef.current?.focus()
        }
        return
      }
      if (translationModelMenuOpen) {
        setTranslationModelMenuOpen(false)
        try {
          translationModelButtonRef.current?.focus({ preventScroll: true })
        } catch {
          translationModelButtonRef.current?.focus()
        }
        return
      }
      if (ttsModelMenuOpen) {
        setTtsModelMenuOpen(false)
        try {
          ttsModelButtonRef.current?.focus({ preventScroll: true })
        } catch {
          ttsModelButtonRef.current?.focus()
        }
        return
      }
      if (bubbleDisplayModeMenuOpen) {
        setBubbleDisplayModeMenuOpen(false)
        try {
          bubbleDisplayModeButtonRef.current?.focus({ preventScroll: true })
        } catch {
          bubbleDisplayModeButtonRef.current?.focus()
        }
        return
      }
      requestMenuBackStep()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [bubbleDisplayModeButtonRef, bubbleDisplayModeMenuOpen, conversationTitle, deleteConversationDialogOpen, isDeletingConversation, isRenamingConversation, menuOpen, renameConversationDialogOpen, requestMenuBackStep, textSizeMenuOpen, translationModelMenuOpen, ttsModelMenuOpen])

  useEffect(() => {
    if (!textSizeMenuOpen) return

    const handlePointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return
      if (textSizeDropdownRef.current?.contains(event.target)) return
      setTextSizeMenuOpen(false)
    }

    window.addEventListener('pointerdown', handlePointerDown)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
    }
  }, [textSizeMenuOpen])

  useEffect(() => {
    if (!menuOpen || menuScreen !== 'feedback') return
    if (feedbackHistoryLoadedRef.current) {
      void loadFeedbackThreads({ silent: true })
      return
    }
    void loadFeedbackThreads()
  }, [loadFeedbackThreads, menuOpen, menuScreen])

  useEffect(() => {
    if (!translationModelMenuOpen) return

    const handlePointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return
      if (translationModelDropdownRef.current?.contains(event.target)) return
      setTranslationModelMenuOpen(false)
    }

    window.addEventListener('pointerdown', handlePointerDown)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
    }
  }, [translationModelMenuOpen])

  useEffect(() => {
    if (!ttsModelMenuOpen) return

    const handlePointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return
      if (ttsModelDropdownRef.current?.contains(event.target)) return
      setTtsModelMenuOpen(false)
    }

    window.addEventListener('pointerdown', handlePointerDown)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
    }
  }, [ttsModelMenuOpen])

  useEffect(() => {
    if (!bubbleDisplayModeMenuOpen) return

    const handlePointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return
      if (bubbleDisplayModeDropdownRef.current?.contains(event.target)) return
      setBubbleDisplayModeMenuOpen(false)
    }

    window.addEventListener('pointerdown', handlePointerDown)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
    }
  }, [bubbleDisplayModeMenuOpen])

  useEffect(() => {
    if (showMenuButton) return

    const closeMenuState = window.setTimeout(() => {
      closeMenuPanel()
    }, 0)

    return () => {
      window.clearTimeout(closeMenuState)
    }
  }, [closeMenuPanel, showMenuButton])

  const closeDeleteAccountDialog = useCallback(() => {
    if (isAuthActionPending) return
    setDeleteAccountDialogOpen(false)
  }, [isAuthActionPending])

  const closeDeleteConversationDialog = useCallback(() => {
    if (isDeletingConversation) return
    setDeleteConversationDialogOpen(false)
  }, [isDeletingConversation])

  const closeRenameConversationDialog = useCallback(() => {
    if (isRenamingConversation) return
    setRenameConversationDialogOpen(false)
    setRenameConversationValue(conversationTitle ?? '')
  }, [conversationTitle, isRenamingConversation])

  const openRenameConversationDialog = useCallback(() => {
    if (!conversationId || isRenamingConversation) return
    setRenameConversationValue(conversationTitle ?? '')
    setRenameConversationDialogOpen(true)
  }, [conversationId, conversationTitle, isRenamingConversation])

  useEffect(() => registerNativeBackHandler(() => {
    if (langSelectorOpen) {
      closeLanguageSelector({ syncHistory: 'back' })
      return true
    }

    if (deleteAccountDialogOpen) {
      if (!isAuthActionPending) {
        closeDeleteAccountDialog()
      }
      return true
    }

    if (renameConversationDialogOpen) {
      if (!isRenamingConversation) {
        closeRenameConversationDialog()
      }
      return true
    }

    if (deleteConversationDialogOpen) {
      if (!isDeletingConversation) {
        closeDeleteConversationDialog()
      }
      return true
    }

    if (textSizeMenuOpen) {
      setTextSizeMenuOpen(false)
      return true
    }

    if (translationModelMenuOpen) {
      setTranslationModelMenuOpen(false)
      return true
    }

    if (ttsModelMenuOpen) {
      setTtsModelMenuOpen(false)
      return true
    }

    if (bubbleDisplayModeMenuOpen) {
      setBubbleDisplayModeMenuOpen(false)
      return true
    }

    // The "+" panel and the attachment menu close on their own back press;
    // the room stays (QA 2026-11-29: one press closed the panel and left the room).
    if (actionPanelOpenFor) {
      slideActionPanelDown()
      return true
    }

    if (isAttachmentMenuOpen) {
      setIsAttachmentMenuOpen(false)
      return true
    }

    if (voiceMessageBarFor) {
      setVoiceMessageBarFor(null)
      return true
    }

    if (isComposerOpen) {
      commitLocalAccountPreferences({
        ...latestAccountPreferencesRef.current,
        inputMode: 'voice',
      })
      setIsComposerOpen(false)
      composerTextareaRef.current?.blur()
      return true
    }

    if (menuHistoryDepthRef.current > 0 || menuOpen) {
      requestMenuBackStep()
      return true
    }

    return false
  }, 10), [
    actionPanelOpenFor,
    slideActionPanelDown,
    isAttachmentMenuOpen,
    voiceMessageBarFor,
    closeDeleteConversationDialog,
    closeDeleteAccountDialog,
    closeLanguageSelector,
    closeRenameConversationDialog,
    commitLocalAccountPreferences,
    deleteAccountDialogOpen,
    deleteConversationDialogOpen,
    isAuthActionPending,
    isComposerOpen,
    isDeletingConversation,
    isRenamingConversation,
    langSelectorOpen,
    menuOpen,
    renameConversationDialogOpen,
    requestMenuBackStep,
    textSizeMenuOpen,
    translationModelMenuOpen,
    ttsModelMenuOpen,
    bubbleDisplayModeMenuOpen,
  ])

  const handleDeleteAccountConfirm = useCallback(() => {
    if (isAuthActionPending) return
    setDeleteAccountDialogOpen(false)
    onDeleteAccount()
  }, [isAuthActionPending, onDeleteAccount])

  useEffect(() => {
    if (!deleteAccountDialogOpen) return
    deleteAccountCancelButtonRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      closeDeleteAccountDialog()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [closeDeleteAccountDialog, deleteAccountDialogOpen])

  useEffect(() => {
    if (!deleteConversationDialogOpen) return
    deleteConversationCancelButtonRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      closeDeleteConversationDialog()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [closeDeleteConversationDialog, deleteConversationDialogOpen])

  useEffect(() => {
    if (!renameConversationDialogOpen) return
    renameConversationInputRef.current?.focus()
    renameConversationInputRef.current?.select()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      closeRenameConversationDialog()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [closeRenameConversationDialog, renameConversationDialogOpen])

  const ensureAudioPlayer = useCallback(() => {
    if (playerAudioRef.current) return playerAudioRef.current
    const audio = new Audio()
    audio.preload = 'auto'
    ;(audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true
    playerAudioRef.current = audio
    // In the native RN app, the native AVAudioSession handles AEC and volume.
    // Creating a WebView AudioContext here conflicts with the native session
    // causing silent TTS playback and STT stalls.  Only use the GainNode
    // path on the regular mobile-web surface where there is no native session.
    if (!isNativeApp()) {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        if (AudioCtx) {
          const ctx = new AudioCtx()
          const source = ctx.createMediaElementSource(audio)
          const gain = ctx.createGain()
          gain.gain.value = 1.0
          source.connect(gain)
          gain.connect(ctx.destination)
          ttsAudioContextRef.current = ctx
          ttsGainNodeRef.current = gain
        }
      } catch { /* fallback: audio plays without gain control */ }
    }
    return audio
  }, [])

  const cleanupCurrentAudio = useCallback(() => {
    // Whatever was playing is cut here; a clip that ended normally was already
    // closed, so this only reports how far an interrupted clip got.
    ttsAgentText.interrupt()
    ttsAgentTextClipRef.current = null
    // A cut stream stops downloading, so the server stops synthesizing it.
    currentStreamClipRef.current?.cancel()
    currentStreamClipRef.current = null
    const player = playerAudioRef.current
    if (player) {
      player.pause()
      player.onended = null
      player.onerror = null
      player.onplaying = null
      player.src = ''
      player.load()
    }
    if (currentAudioUrlRef.current) {
      URL.revokeObjectURL(currentAudioUrlRef.current)
      currentAudioUrlRef.current = null
    }
  }, [ttsAgentText])

  const clearTtsWaitTimer = useCallback(() => {
    if (ttsWaitTimerRef.current) {
      window.clearTimeout(ttsWaitTimerRef.current)
      ttsWaitTimerRef.current = null
    }
  }, [])

  const clearNativeTtsEventTimer = useCallback(() => {
    if (nativeTtsEventTimerRef.current !== null) {
      window.clearTimeout(nativeTtsEventTimerRef.current)
      nativeTtsEventTimerRef.current = null
    }
  }, [])

  const sendNativeTtsStopCommand = useCallback((reason: NativeTtsStopReason) => {
    ttsAgentText.interrupt()
    ttsAgentTextClipRef.current = null
    if (!isNativeApp()) return
    window.ReactNativeWebView!.postMessage(JSON.stringify({
      type: 'native_tts_stop',
      payload: { reason },
    }))
  }, [ttsAgentText])

  const allocateNativeTtsPlaybackId = useCallback((playbackKey: string) => {
    nativeTtsPlaybackSeqRef.current += 1
    return `${playbackKey}::${nativeTtsPlaybackSeqRef.current}`
  }, [])

  // Frees the player if the native end/stop/error event never arrives. The
  // timeout comes from the clip's own length, so a long clip cannot let the
  // queue move on while it is still playing.
  const armNativeTtsEventTimeout = useCallback((playbackId: string, playbackKey: string, timeoutMs: number) => {
    if (!isNativeApp()) return
    clearNativeTtsEventTimer()
    activeNativeTtsPlaybackIdRef.current = playbackId
    activeNativeTtsUtteranceIdRef.current = playbackKey
    nativeTtsEventTimerRef.current = window.setTimeout(() => {
      if (
        activeNativeTtsPlaybackIdRef.current !== playbackId
        && activeNativeTtsUtteranceIdRef.current !== playbackKey
      ) {
        return
      }
      activeNativeTtsPlaybackIdRef.current = null
      activeNativeTtsUtteranceIdRef.current = null
      nativeTtsEventTimerRef.current = null
      ttsAgentText.interrupt()
      ttsAgentTextClipRef.current = null
      currentTtsClipSeqRef.current += 1
      currentTtsItemRef.current = null
      setSpeakingItem(prev => (prev?.playbackKey === playbackKey ? null : prev))
      isTtsProcessingRef.current = false
      processTtsQueueRef.current()
    }, timeoutMs)
  }, [clearNativeTtsEventTimer, ttsAgentText])

  // Lets earphone mode hand over its next clip once the player is idle. Always
  // deferred so the controller is never re-entered from inside a dispatch.
  const scheduleEarphoneAutoReadPump = useCallback(() => {
    if (typeof window === 'undefined') return
    if (!earphoneAutoReadArmedRef.current) return
    if (earphoneAutoReadPumpTimerRef.current !== null) return
    earphoneAutoReadPumpTimerRef.current = window.setTimeout(() => {
      earphoneAutoReadPumpTimerRef.current = null
      earphoneAutoReadControllerRef.current?.pump()
    }, 0)
  }, [])

  const processTtsQueue = useCallback(() => {
    if (isTtsProcessingRef.current) return
    // Re-checked from the stores on every step (after a native end/stop, an
    // HTML `ended`, a refused start): React state would lag one render, and an
    // auto item must never start once the gate is closed.
    if (!earphoneAutoReadArmedRef.current || !isEarphoneAutoReadGateOpenNow()) {
      ttsQueueRef.current = keepManualTtsQueueItems(ttsQueueRef.current)
    }

    const queue = ttsQueueRef.current
    if (queue.length === 0) {
      clearTtsWaitTimer()
      clearNativeTtsEventTimer()
      activeNativeTtsPlaybackIdRef.current = null
      activeNativeTtsUtteranceIdRef.current = null
      currentTtsItemRef.current = null
      setSpeakingItem(null)
      scheduleEarphoneAutoReadPump()
      return
    }

    const front = queue[0]

    // Front item is waiting for audio — set a timeout to skip if it never arrives
    if (!front.audioBlob) {
      if (!ttsWaitTimerRef.current) {
        ttsWaitTimerRef.current = window.setTimeout(() => {
          ttsWaitTimerRef.current = null
          const q = ttsQueueRef.current
          if (q.length > 0 && !q[0].audioBlob) {
            q.shift()
          }
          processTtsQueueRef.current()
        }, TTS_AUDIO_WAIT_TIMEOUT_MS)
      }
      return
    }

    // Front item has audio — play it
    clearTtsWaitTimer()
    const next = queue.shift()!
    const clipAudio = next.audioBlob!
    isTtsProcessingRef.current = true
    cleanupCurrentAudio()
    currentTtsClipSeqRef.current += 1
    const clipSeq = currentTtsClipSeqRef.current
    currentTtsItemRef.current = { playbackKey: next.playbackKey, mode: next.mode, seq: clipSeq }
    setSpeakingItem({
      playbackKey: next.playbackKey,
      utteranceId: next.utteranceId,
      language: next.language,
      kind: next.kind,
      mode: next.mode,
      seq: clipSeq,
      started: false,
    })

    const isCurrentClip = () => currentTtsClipSeqRef.current === clipSeq
    const agentTextClip: TtsAgentTextClip | null = next.text
      ? { key: `${next.playbackKey}::${clipSeq}`, playbackKey: next.playbackKey, text: next.text, durationMs: 0 }
      : null

    // Pending "…" -> animated bars, only once sound really comes out.
    const markPlaybackStarted = () => {
      if (!isCurrentClip()) return
      if (agentTextClip) ttsAgentText.start(agentTextClip.key, agentTextClip.text, agentTextClip.durationMs)
      setSpeakingItem(prev => (prev && prev.seq === clipSeq && !prev.started ? { ...prev, started: true } : prev))
    }

    const onPlaybackDone = () => {
      if (!isCurrentClip()) return
      clearNativeTtsEventTimer()
      activeNativeTtsPlaybackIdRef.current = null
      activeNativeTtsUtteranceIdRef.current = null
      currentTtsItemRef.current = null
      setSpeakingItem(prev => (prev?.playbackKey === next.playbackKey ? null : prev))
      isTtsProcessingRef.current = false
      processTtsQueueRef.current()
    }

    // Shells with `ttsStream` play the pieces of a clip that is still
    // arriving; the sentence starts before the clip is complete.
    const playStreamViaNativeBridge = (clip: StreamingTtsClip) => {
      const playbackId = allocateNativeTtsPlaybackId(next.playbackKey)
      currentStreamClipRef.current = clip
      const post = (type: string, payload: Record<string, unknown>) => {
        window.ReactNativeWebView!.postMessage(JSON.stringify({ type, payload }))
      }
      if (agentTextClip) {
        // The length is only known at the end; 0 lets agent text pace itself.
        agentTextClip.durationMs = clip.isComplete ? clip.durationMs : 0
        ttsAgentTextClipRef.current = agentTextClip
      }
      post('native_tts_stream_start', {
        playbackId,
        utteranceId: next.playbackKey,
        sampleRate: clip.sampleRate,
        ...(next.mode === 'auto' && !isSpeakerModeClient() ? { stopOnEarphoneDisconnect: true } : {}),
      })
      armNativeTtsEventTimeout(playbackId, next.playbackKey, NATIVE_TTS_STREAM_WATCHDOG_TIMEOUT_MS)
      // `subscribe` replays the pieces already in before it returns.
      let unsubscribe = () => {}
      unsubscribe = clip.subscribe({
        onChunk: (chunk) => {
          if (!isCurrentClip()) {
            unsubscribe()
            clip.cancel()
            return
          }
          post('native_tts_stream_chunk', { playbackId, audioBase64: bytesToBase64(chunk) })
        },
        onEnd: () => {
          if (!isCurrentClip()) return
          post('native_tts_stream_end', { playbackId })
          // Now the length is known: the usual watchdog for a clip this long.
          if (activeNativeTtsPlaybackIdRef.current === playbackId) {
            armNativeTtsEventTimeout(playbackId, next.playbackKey, resolveNativeTtsWatchdogTimeoutMs({
              durationMs: clip.durationMs,
              byteLength: clip.size,
            }))
          }
        },
      })
      if (shouldTreatNativeTtsPostAsStart(isNativeAudioRouteSupported(getNativeAudioRouteSnapshot()))) {
        markPlaybackStarted()
      }
    }

    const playViaNativeBridge = async () => {
      try {
        if (isStreamingTtsClip(clipAudio) && parseNativeTtsStreamCapability(readCachedNativeShellCapabilities())) {
          playStreamViaNativeBridge(clipAudio)
          return
        }
        const audioBlob = await resolveTtsClipBlob(clipAudio)
        if (!isCurrentClip()) return
        const playbackId = allocateNativeTtsPlaybackId(next.playbackKey)
        const audioBytes = new Uint8Array(await audioBlob.arrayBuffer())
        const contentType = audioBlob.type || 'audio/mpeg'
        const estimatedDurationMs = estimateTtsAudioDurationMs(audioBytes, contentType)
        const watchdogTimeoutMs = resolveNativeTtsWatchdogTimeoutMs({
          durationMs: estimatedDurationMs,
          byteLength: audioBytes.byteLength,
        })
        if (agentTextClip) {
          agentTextClip.durationMs = estimatedDurationMs ?? 0
          // `tts_started` from the shell starts the agent text (see the listener).
          ttsAgentTextClipRef.current = agentTextClip
        }
        const audioBase64 = bytesToBase64(audioBytes)
        // Stopped (falling edge, manual tap, reset) while the clip was read.
        if (!isCurrentClip()) return
        window.ReactNativeWebView!.postMessage(JSON.stringify({
          type: 'native_tts_play',
          payload: {
            playbackId,
            utteranceId: next.playbackKey,
            audioBase64,
            contentType,
            // Auto clips only: the shell cuts the clip the moment the route
            // leaves the earphones. Manual clips keep today's behavior, and
            // speaker mode plays out loud on purpose.
            ...(next.mode === 'auto' && !isSpeakerModeClient() ? { stopOnEarphoneDisconnect: true } : {}),
          },
        }))
        armNativeTtsEventTimeout(playbackId, next.playbackKey, watchdogTimeoutMs)
        // Shells that report audio routes also report `tts_started`.
        if (shouldTreatNativeTtsPostAsStart(isNativeAudioRouteSupported(getNativeAudioRouteSnapshot()))) {
          markPlaybackStarted()
        }
      } catch {
        onPlaybackDone()
      }
    }

    const playViaHtmlAudio = async () => {
      clearNativeTtsEventTimer()
      activeNativeTtsPlaybackIdRef.current = null
      activeNativeTtsUtteranceIdRef.current = null
      const audio = ensureAudioPlayer()

      const ctx = ttsAudioContextRef.current
      if (ctx && ctx.state === 'suspended') {
        try { await ctx.resume() } catch { /* best-effort */ }
      }
      if (!isCurrentClip()) return
      if (next.mode === 'auto' && isNativeApp()) {
        const connected = isSpeakerModeClient() || await confirmNativeEarphonesConnected()
        if (!isCurrentClip()) return
        if (!connected || !earphoneAutoReadArmedRef.current || !isEarphoneAutoReadGateOpenNow()) {
          onPlaybackDone()
          return
        }
      }

      const audioBlob = await resolveTtsClipBlob(clipAudio)
      if (!isCurrentClip()) return
      const objectUrl = URL.createObjectURL(audioBlob)
      currentAudioUrlRef.current = objectUrl
      audio.src = objectUrl

      audio.onplaying = () => {
        if (agentTextClip) agentTextClip.durationMs = Number.isFinite(audio.duration) ? audio.duration * 1000 : 0
        markPlaybackStarted()
      }

      audio.onended = () => {
        if (agentTextClip) ttsAgentText.finish(agentTextClip.key)
        if (currentAudioUrlRef.current === objectUrl) {
          URL.revokeObjectURL(objectUrl)
          currentAudioUrlRef.current = null
        }
        onPlaybackDone()
      }

      audio.onerror = () => {
        if (isCurrentClip()) ttsAgentText.interrupt()
        if (currentAudioUrlRef.current === objectUrl) {
          URL.revokeObjectURL(objectUrl)
          currentAudioUrlRef.current = null
        }
        onPlaybackDone()
      }

      audio.play().catch(() => {
        // A stop (pause + src reset) also rejects play(); that clip is gone.
        if (!isCurrentClip()) return
        if (currentAudioUrlRef.current === objectUrl) {
          URL.revokeObjectURL(objectUrl)
          currentAudioUrlRef.current = null
        }
        currentTtsItemRef.current = null
        // A rejected clip is retried through the queue (and fresh route check),
        // never by resuming a stale audio element after an output change.
        cleanupCurrentAudio()
        setSpeakingItem(prev => (prev?.playbackKey === next.playbackKey ? null : prev))
        ttsNeedsUnlockRef.current = true
        // Re-insert at front of queue so it can be retried after audio unlock
        ttsQueueRef.current.unshift(next)
        isTtsProcessingRef.current = false
      })
    }

    // iOS shells always play natively; Android shells do once they report
    // `nativeTts` (they lower other apps' volume while the clip plays).
    // Older Android shells keep the HTML audio path.
    if (shouldPlayTtsViaNativeShell({
      isNativeApp: isNativeApp(),
      isIOS: isLikelyIOSPlatform(),
      capabilities: readCachedNativeShellCapabilities(),
    })) {
      void playViaNativeBridge()
    } else {
      void playViaHtmlAudio()
    }
  }, [allocateNativeTtsPlaybackId, armNativeTtsEventTimeout, cleanupCurrentAudio, clearNativeTtsEventTimer, clearTtsWaitTimer, ensureAudioPlayer, scheduleEarphoneAutoReadPump, ttsAgentText])

  useEffect(() => {
    processTtsQueueRef.current = processTtsQueue
  }, [processTtsQueue])

  // Listen for native TTS playback events (only in native app).
  useEffect(() => {
    if (!isNativeApp()) return

    const handleNativeTtsEvent = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail
      const activeClip = {
        playbackId: activeNativeTtsPlaybackIdRef.current,
        playbackKey: activeNativeTtsUtteranceIdRef.current,
      }
      const eventType = detail && typeof detail === 'object' ? (detail as { type?: unknown }).type : null
      if (
        (eventType === 'tts_ended' || eventType === 'tts_stopped' || eventType === 'tts_error')
        && isNativeTtsEventForActiveClip(detail as NativeTtsEventDetail, activeClip)
      ) {
        // Played to the end: the rest of the sentence goes out. Stopped or
        // failed: only what was heard.
        if (eventType === 'tts_ended') ttsAgentText.finish(ttsAgentTextClipRef.current?.key)
        else ttsAgentText.interrupt()
        ttsAgentTextClipRef.current = null
      }
      applyNativeTtsEvent(detail, activeClip, {
        finishCurrentClip: () => {
          const finishedSeq = currentTtsItemRef.current?.seq ?? null
          activeNativeTtsPlaybackIdRef.current = null
          activeNativeTtsUtteranceIdRef.current = null
          clearNativeTtsEventTimer()
          currentTtsClipSeqRef.current += 1
          currentTtsItemRef.current = null
          isTtsProcessingRef.current = false
          setSpeakingItem(prev => (finishedSeq === null || prev?.seq === finishedSeq ? null : prev))
        },
        markStarted: (playbackKey) => {
          const agentTextClip = ttsAgentTextClipRef.current
          if (agentTextClip && agentTextClip.playbackKey === playbackKey) {
            ttsAgentText.start(agentTextClip.key, agentTextClip.text, agentTextClip.durationMs)
          }
          setSpeakingItem(prev => (
            prev && !prev.started && prev.playbackKey === playbackKey ? { ...prev, started: true } : prev
          ))
        },
        // The shell stopped, or refused to start (no `tts_started`), an auto
        // clip because no earphone output is left. Closing the gate here runs
        // the falling edge synchronously, before the queue step below and
        // before the route event lands, so no next auto clip reaches the
        // speaker and the refused clip's "…" clears.
        markEarphonesDisconnected: markNativeAudioRouteDisconnected,
        advanceQueue: () => processTtsQueueRef.current(),
      })
    }

    window.addEventListener(NATIVE_TTS_EVENT, handleNativeTtsEvent as EventListener)
    return () => {
      window.removeEventListener(NATIVE_TTS_EVENT, handleNativeTtsEvent as EventListener)
    }
  }, [clearNativeTtsEventTimer, ttsAgentText])

  // Reserve a slot in the TTS queue when a TTS request is about to be made.
  // This ensures playback order matches utterance order regardless of response arrival order.
  const handleTtsRequested = useCallback((utteranceId: string, language: string) => {
    if (!enableAutoTTS || !isSoundEnabled) return
    const queue = ttsQueueRef.current
    const playbackKey = buildTranslationBubblePlaybackKey(utteranceId, language)
    if (queue.some(item => item.playbackKey === playbackKey)) {
      return
    }
    queue.push({
      playbackKey,
      utteranceId,
      audioBlob: null,
      language,
      kind: 'translation',
      mode: 'auto',
    })
  }, [enableAutoTTS, isSoundEnabled])

  // Handle TTS audio received inline with translation response.
  const handleTtsAudio = useCallback((utteranceId: string, audioBlob: Blob, language: string) => {
    if (!enableAutoTTS || !isSoundEnabled) return
    const queue = ttsQueueRef.current
    const playbackKey = buildTranslationBubblePlaybackKey(utteranceId, language)
    // Fill in existing placeholder
    const existing = queue.find(item => item.playbackKey === playbackKey)
    if (existing) {
      existing.audioBlob = audioBlob
      existing.language = language
    } else {
      // No placeholder (edge case) — append to end
      queue.push({
        playbackKey,
        utteranceId,
        audioBlob,
        language,
        kind: 'translation',
        mode: 'auto',
      })
    }
    processTtsQueue()
  }, [enableAutoTTS, isSoundEnabled, processTtsQueue])

  const handleTtsCanceled = useCallback((utteranceId: string) => {
    const queue = ttsQueueRef.current
    const nextQueue = queue.filter((item) => item.utteranceId !== utteranceId || item.mode === 'manual')
    if (nextQueue.length === queue.length) return
    ttsQueueRef.current = nextQueue
    clearTtsWaitTimer()
    processTtsQueue()
  }, [clearTtsWaitTimer, processTtsQueue])

  const synthesizeBubbleTtsViaApi = useCallback(async (input: {
    playbackKey: string
    text: string
    language: string
    signal?: AbortSignal
  }): Promise<TtsClipAudio | null> => {
    const text = input.text.trim()
    const language = input.language.trim()
    if (!text || !language) return null

    const sessionKey = resolveConversationSessionKey()
    const trackingUserId = getOrCreateTrackingUserId()
    const wantsStream = isNativeApp() && parseNativeTtsStreamCapability(readCachedNativeShellCapabilities())

    try {
      const response = await fetch(TTS_API_PATH, {
        method: 'POST',
        signal: input.signal,
        headers: {
          'Content-Type': 'application/json',
          ...buildTrackingRequestHeaders({
            sessionKey,
            trackingUserId,
            nativeAppUpdate,
          }),
        },
        body: JSON.stringify({
          text,
          language,
          sessionKey,
          clientMessageId: input.playbackKey,
          // Same model as auto TTS; omitted while the user has not picked one (server default).
          ...(requestTtsModel ? { ttsModel: requestTtsModel } : {}),
          // Only shells that play a clip while it is still arriving ask for a stream.
          ...(wantsStream ? { stream: true } : {}),
        }),
      })
      if (response.status === 402) notifyCoinsExhausted({ userInitiated: true })
      if (!response.ok) return null
      applyCoinBalanceFromHeaders(response.headers)
      // Streamed PCM: usable from its first audio. A server that answers with a
      // whole clip anyway (streaming switched off) falls through to the blob.
      const streamedSampleRate = wantsStream ? parseStreamedPcmSampleRate(response.headers.get('content-type')) : null
      if (wantsStream) lastTtsAnswerStreamedRef.current = streamedSampleRate !== null
      if (streamedSampleRate !== null && response.body) {
        return await readStreamingTtsResponse(response.body, streamedSampleRate)
      }
      const arrayBuffer = await response.arrayBuffer()
      if (!arrayBuffer || arrayBuffer.byteLength === 0) return null
      return new Blob([arrayBuffer], {
        type: response.headers.get('content-type') || 'audio/mpeg',
      })
    } catch {
      return null
    }
  }, [nativeAppUpdate, requestTtsModel, resolveConversationSessionKey])

  const {
    utterances,
    liveUtterances,
    partialTranscript,
    volume,
    startRecording,
    stopRecording,
    submitExternalUtterance,
    refreshConversationMessages,
    clearConversationHistory,
    prepareForDeletion,
    isActive,
    isReady,
    isConnecting,
    isError,
    isAutoReconnecting,
    autoReconnectPausedCount,
    isNativeSttSessionOwner,
    usageSec,
    isLimitReached,
    usageLimitSec,
    loadOlderUtterances,
    hasOlderUtterances,
    isStorageHydrated,
    persistedUtteranceCount,
    leaveNotices,
    inviteNotices,
    voiceTalkNotices,
    operatorDisclosure,
    isInitialServerHydrationPending,
    replaceConversationHistoryForQa,
    sendAgentText,
    // Demo animation states
    isDemoAnimating,
    demoTypingText,
    demoTypingLang,
    demoTypingTranslations,
  } = useRealtimeSTT({
    eagerPartialTranslate: Boolean(trialSpeechLength),
    targetLanguages: effectiveTranslationLanguages,
    onLimitReached,
    onTtsRequested: handleTtsRequested,
    onTtsAudio: handleTtsAudio,
    onTtsCanceled: handleTtsCanceled,
    enableTts: enableAutoTTS && isSoundEnabled,
    // In a call the other voices come out of this phone: without the echo
    // canceller the microphone would transcribe them as this viewer's words.
    enableAec: aecEnabled || speakerModeAecEnabled || voiceTalkState.joined,
    // What is said in a call is a caption for some people in the call only.
    suppressLivePreview: voiceTalkState.joined,
    externalPreviews: voiceTalkCaptionDrafts,
    captureSource: sttCaptureSource,
    earphoneMicrophone: earphoneMicrophoneEnabled,
    sonioxManualFinalizeSilenceMs,
    sttSegmentationMode: sttSegmentationMode ?? DEFAULT_STT_SEGMENTATION_MODE,
    sonioxEndpointMaxDelayMs,
    sonioxEndpointTuningStep,
    conversationId,
    isVisible,
    sessionKeyOverride,
    storageNamespace,
    translationModel: requestTranslationModel,
    ttsModel: requestTtsModel,
    viewerUserId,
    viewerImage,
  })

  useEffect(() => {
    sendAgentTextRef.current = sendAgentText
  }, [sendAgentText])

  useEffect(() => () => {
    // Leaving the room closes any open agent-text turn.
    ttsAgentText.interrupt()
    ttsAgentText.dispose()
  }, [ttsAgentText])
  // A session that dropped and is coming back on its own still counts as
  // running: the gap between the drop and the new session is not a stop.
  const isSttSessionRunning = isAutoReconnecting || (isNativeAppRuntime
    ? (isNativeSttSessionOwner && (isConnecting || isReady || isActive))
    : (isConnecting || isReady || isActive))
  nativePipSttRunningRef.current = isSttSessionRunning
  // Speech recognition uses Hash while it runs: say so when it starts and stops.
  const coinRateSttRunningRef = useRef(isSttSessionRunning)
  useEffect(() => {
    if (coinRateSttRunningRef.current === isSttSessionRunning) return
    coinRateSttRunningRef.current = isSttSessionRunning
    showCoinRateToast('speech', isSttSessionRunning, uiLocale)
  }, [isSttSessionRunning, uiLocale])
  const onSttSessionRunningChangeRef = useRef(onSttSessionRunningChange)

  useEffect(() => {
    onSttSessionRunningChangeRef.current = onSttSessionRunningChange
  }, [onSttSessionRunningChange])

  useEffect(() => {
    onSttSessionRunningChangeRef.current?.(isSttSessionRunning)
  }, [isSttSessionRunning])

  // While it was down the conversation list may have marked this room paused
  // (native STT was off for a moment). Back up: say it is running again.
  const wasAutoReconnectingRef = useRef(isAutoReconnecting)
  useEffect(() => {
    const wasAutoReconnecting = wasAutoReconnectingRef.current
    wasAutoReconnectingRef.current = isAutoReconnecting
    if (wasAutoReconnecting && !isAutoReconnecting && isSttSessionRunning) {
      onSttSessionRunningChangeRef.current?.(true)
    }
  }, [isAutoReconnecting, isSttSessionRunning])

  // It did not come back: the room is paused, and a toast says how to resume.
  const sttReconnectCopy = useMemo(() => resolveSttReconnectCopy(uiLocale), [uiLocale])
  const shownAutoReconnectPausedCountRef = useRef(autoReconnectPausedCount)
  useEffect(() => {
    if (shownAutoReconnectPausedCountRef.current === autoReconnectPausedCount) return
    shownAutoReconnectPausedCountRef.current = autoReconnectPausedCount
    toast(sttReconnectCopy.paused, { id: 'stt-reconnect-paused', duration: 4000 })
  }, [autoReconnectPausedCount, sttReconnectCopy])

  const isSttListening = isSttSessionRunning && !isConnecting && (isReady || isActive)
  const onSttListeningChangeRef = useRef(onSttListeningChange)
  useEffect(() => {
    onSttListeningChangeRef.current = onSttListeningChange
  }, [onSttListeningChange])
  useEffect(() => {
    onSttListeningChangeRef.current?.(isSttListening)
  }, [isSttListening])

  const conversationStatsReportTimerRef = useRef<number | null>(null)
  const latestConversationStatsRef = useRef({
    usageSec,
    messageCount: persistedUtteranceCount,
  })
  const lastReportedConversationStatsRef = useRef<{
    usageSec: number
    messageCount: number
  } | null>(null)
  const onConversationStatsChangeRef = useRef(onConversationStatsChange)
  onConversationStatsChangeRef.current = onConversationStatsChange
  latestConversationStatsRef.current = {
    usageSec,
    messageCount: persistedUtteranceCount,
  }

  useEffect(() => {
    const nextStats = latestConversationStatsRef.current
    const previousStats = lastReportedConversationStatsRef.current
    const shouldReportImmediately = previousStats === null
      || previousStats.messageCount !== nextStats.messageCount
      || !isSttSessionRunning

    if (shouldReportImmediately) {
      if (conversationStatsReportTimerRef.current !== null) {
        window.clearTimeout(conversationStatsReportTimerRef.current)
        conversationStatsReportTimerRef.current = null
      }
      lastReportedConversationStatsRef.current = nextStats
      onConversationStatsChangeRef.current?.(nextStats)
      return
    }

    if (conversationStatsReportTimerRef.current !== null) return
    conversationStatsReportTimerRef.current = window.setTimeout(() => {
      conversationStatsReportTimerRef.current = null
      const latestStats = latestConversationStatsRef.current
      lastReportedConversationStatsRef.current = latestStats
      onConversationStatsChangeRef.current?.(latestStats)
    }, CONVERSATION_STATS_REPORT_INTERVAL_MS)
  }, [isSttSessionRunning, persistedUtteranceCount, usageSec])

  useEffect(() => () => {
    if (conversationStatsReportTimerRef.current === null) return
    window.clearTimeout(conversationStatsReportTimerRef.current)
    conversationStatsReportTimerRef.current = null
  }, [])

  const committedUtteranceIdsRef = useRef<Set<string>>(new Set())
  committedUtteranceIdsRef.current = new Set(utterances.map((utterance) => utterance.id))
  const lastReportedUtteranceRef = useRef<LatestUtteranceReport | null>(null)
  const liveUtterancePreviewTimerRef = useRef<number | null>(null)
  const lastReportedLiveUtterancePreviewRef = useRef<{
    utteranceId: string
    preview: string
  } | null>(null)
  const onLatestUtterancePreviewChangeRef = useRef(onLatestUtterancePreviewChange)

  useEffect(() => {
    onLatestUtterancePreviewChangeRef.current = onLatestUtterancePreviewChange
  }, [onLatestUtterancePreviewChange])

  useEffect(() => {
    if (!onLatestUtteranceChange && !onLatestUtterancePreviewChangeRef.current) return
    const latestUtterance = utterances[utterances.length - 1]
    const latestPayload = latestUtterance
      ? buildLatestUtterancePayload(
        latestUtterance,
        preferredDisplayLanguage,
        preferredDisplayLanguages,
        resolvedDefaultDisplayLanguage,
        normalizedDisplayLanguageOptions,
        othersOnlyLanguages,
      )
      : null
    if (!latestPayload || !latestUtterance) return

    const update = resolveLatestUtteranceReport(
      lastReportedUtteranceRef.current,
      latestUtterance.id,
      latestPayload,
    )
    if (!update) return
    const isNewFinalUtterance = update.isNewUtterance
    if (isNewFinalUtterance) {
      if (liveUtterancePreviewTimerRef.current !== null) {
        window.clearTimeout(liveUtterancePreviewTimerRef.current)
        liveUtterancePreviewTimerRef.current = null
      }
      lastReportedLiveUtterancePreviewRef.current = null
      onLatestUtterancePreviewChangeRef.current?.(null)
    }

    lastReportedUtteranceRef.current = update.report
    onLatestUtteranceChange?.(update.report.payload, isNewFinalUtterance)
  }, [
    onLatestUtteranceChange,
    utterances,
    preferredDisplayLanguage,
    preferredDisplayLanguages,
    resolvedDefaultDisplayLanguage,
    normalizedDisplayLanguageOptions,
    othersOnlyLanguages,
  ])

  useEffect(() => {
    const onPreviewChange = onLatestUtterancePreviewChangeRef.current
    if (!onPreviewChange) return

    if (liveUtterancePreviewTimerRef.current !== null) {
      window.clearTimeout(liveUtterancePreviewTimerRef.current)
      liveUtterancePreviewTimerRef.current = null
    }

    const latestLiveUtterance = [...liveUtterances]
      .reverse()
      .find((utterance) => (
        !committedUtteranceIdsRef.current.has(utterance.id)
        && Boolean(utterance.originalText.trim())
      ))
    const latestPayload = latestLiveUtterance
      ? buildLatestUtterancePayload(
        latestLiveUtterance,
        preferredDisplayLanguage,
        preferredDisplayLanguages,
        resolvedDefaultDisplayLanguage,
        normalizedDisplayLanguageOptions,
        othersOnlyLanguages,
      )
      : null

    if (!latestLiveUtterance || !latestPayload) {
      if (lastReportedLiveUtterancePreviewRef.current) {
        lastReportedLiveUtterancePreviewRef.current = null
        onPreviewChange(null)
      }
      return
    }

    const previousPreview = lastReportedLiveUtterancePreviewRef.current
    if (
      previousPreview?.utteranceId === latestLiveUtterance.id
      && previousPreview.preview === latestPayload.preview
    ) {
      return
    }

    const previewUtteranceId = latestLiveUtterance.id
    const previewPayload = latestPayload
    liveUtterancePreviewTimerRef.current = window.setTimeout(() => {
      liveUtterancePreviewTimerRef.current = null
      if (committedUtteranceIdsRef.current.has(previewUtteranceId)) {
        lastReportedLiveUtterancePreviewRef.current = null
        onPreviewChange(null)
        return
      }

      lastReportedLiveUtterancePreviewRef.current = {
        utteranceId: previewUtteranceId,
        preview: previewPayload.preview,
      }
      onPreviewChange(previewPayload)
    }, LIVE_UTTERANCE_PREVIEW_DEBOUNCE_MS)

    return () => {
      if (liveUtterancePreviewTimerRef.current !== null) {
        window.clearTimeout(liveUtterancePreviewTimerRef.current)
        liveUtterancePreviewTimerRef.current = null
      }
    }
  }, [
    liveUtterances,
    utterances,
    preferredDisplayLanguage,
    preferredDisplayLanguages,
    resolvedDefaultDisplayLanguage,
    normalizedDisplayLanguageOptions,
    othersOnlyLanguages,
  ])

  const chatBubbleTextClassName = TEXT_SIZE_CLASS_BY_LEVEL[textSizeLevel] || TEXT_SIZE_CLASS_BY_LEVEL[DEFAULT_TEXT_SIZE_LEVEL]
  const textSizePreviewLanguage = effectiveTranslationLanguages[0] || fallbackLanguages[0] || DEFAULT_STT_LANGUAGES[0] || 'en'
  const textSizePreviewBadgeLabel = textSizePreviewLanguage.trim().replace('_', '-').split('-')[0]?.toUpperCase() || 'EN'
  const textSizePreviewLabel = `Level ${textSizeLevel}`
  // Boost TTS volume while STT is active to compensate for iOS
  // .playAndRecord audio session reducing speaker output.
  useEffect(() => {
    const gain = ttsGainNodeRef.current
    if (!gain) return
    gain.gain.value = isActive ? TTS_STT_GAIN : 1.0
  }, [isActive])

  useEffect(() => {
    utterancesRef.current = utterances
  }, [utterances])

  // Re-evaluate queue after utterance state commit.
  // This closes the race where inline TTS arrives before translationFinalized state is rendered.
  useEffect(() => {
    if (!enableAutoTTS || !isSoundEnabled) return
    if (isTtsProcessingRef.current) return
    if (ttsQueueRef.current.length === 0) return
    const timerId = window.setTimeout(() => {
      processTtsQueue()
    }, 0)
    return () => {
      window.clearTimeout(timerId)
    }
  }, [enableAutoTTS, isSoundEnabled, processTtsQueue, utterances])



  const primeAudioPlayback = useCallback(async (force = false): Promise<boolean> => {
    if (!force && isAudioPrimedRef.current) return true
    try {
      const player = ensureAudioPlayer()
      // Resume TTS AudioContext if suspended (iOS requires user gesture).
      if (ttsAudioContextRef.current?.state === 'suspended') {
        await ttsAudioContextRef.current.resume()
      }
      // Don't interrupt active TTS playback.
      if (!player.paused && !player.ended) {
        isAudioPrimedRef.current = true
        ttsNeedsUnlockRef.current = false
        return true
      }
      player.src = SILENT_WAV_DATA_URI
      player.volume = 0
      await player.play()
      player.pause()
      player.currentTime = 0
      player.volume = 1
      player.src = ''
      player.load()
      isAudioPrimedRef.current = true
      ttsNeedsUnlockRef.current = false
      return true
    } catch {
      const player = playerAudioRef.current
      if (player) {
        // Ensure failed priming never leaves the shared player muted.
        player.volume = 1
        if (
          player.src === SILENT_WAV_DATA_URI
          || player.src.startsWith('data:audio/wav;base64,')
        ) {
          player.pause()
          player.currentTime = 0
          player.src = ''
          player.load()
        }
      }
      isAudioPrimedRef.current = false
      return false
    }
  }, [ensureAudioPlayer])

  const resumeTtsPlayback = useCallback((withPriming = false) => {
    const hasPlayableQueueItem = ttsQueueRef.current.some(item => (
      item.mode === 'manual' || earphoneAutoReadArmedRef.current
    ))
    if ((!enableAutoTTS || !isSoundEnabled) && !hasPlayableQueueItem) return
    const current = playerAudioRef.current
    if (current && isTtsProcessingRef.current && currentTtsItemRef.current
      && current.getAttribute('src') && !current.ended && current.paused) {
      if (currentTtsItemRef.current.mode === 'auto' && !isEarphoneAutoReadGateOpenNow()) return
      void current.play().then(() => {
        ttsNeedsUnlockRef.current = false
      }).catch(() => {
        ttsNeedsUnlockRef.current = true
      })
      return
    }

    if (withPriming && ttsNeedsUnlockRef.current) {
      void primeAudioPlayback(true).then((ok) => {
        if (!ok) {
          ttsNeedsUnlockRef.current = true
          return
        }
        ttsNeedsUnlockRef.current = false
        processTtsQueue()
      })
      return
    }

    if (!isTtsProcessingRef.current) {
      processTtsQueue()
    }
  }, [enableAutoTTS, isSoundEnabled, primeAudioPlayback, processTtsQueue])

  const clearStopClickResumeTimers = useCallback(() => {
    if (stopClickResumeTimerIdsRef.current.length === 0) return
    for (const id of stopClickResumeTimerIdsRef.current) {
      window.clearTimeout(id)
    }
    stopClickResumeTimerIdsRef.current = []
  }, [])

  const scheduleTtsResumeAfterStopClick = useCallback(() => {
    if ((!enableAutoTTS || !isSoundEnabled) && !earphoneAutoReadArmedRef.current) return
    resumeTtsPlayback(true)
    const delays = [140, 420]
    for (const delay of delays) {
      const timerId = window.setTimeout(() => {
        stopClickResumeTimerIdsRef.current = stopClickResumeTimerIdsRef.current.filter(id => id !== timerId)
        resumeTtsPlayback(true)
      }, delay)
      stopClickResumeTimerIdsRef.current.push(timerId)
    }
  }, [enableAutoTTS, isSoundEnabled, resumeTtsPlayback])

  // TTS stop policy:
  // - STT stop path must NOT stop TTS.
  // - native_tts_stop is allowed only for mute/off, force reset, and unmount.
  const forceStopTtsPlayback = useCallback((
    reason: NativeTtsStopReason,
    options?: { clearSpeakingItem?: boolean },
  ) => {
    clearStopClickResumeTimers()
    clearTtsWaitTimer()
    clearNativeTtsEventTimer()
    activeNativeTtsPlaybackIdRef.current = null
    activeNativeTtsUtteranceIdRef.current = null
    ttsQueueRef.current = []
    currentTtsClipSeqRef.current += 1
    currentTtsItemRef.current = null
    isTtsProcessingRef.current = false
    ttsNeedsUnlockRef.current = false
    cleanupCurrentAudio()
    if (options?.clearSpeakingItem) {
      setSpeakingItem(null)
    }
    sendNativeTtsStopCommand(reason)
  }, [cleanupCurrentAudio, clearNativeTtsEventTimer, clearStopClickResumeTimers, clearTtsWaitTimer, sendNativeTtsStopCommand])

  // Earphone-mode falling edge: stop the current AUTO clip at once and drop
  // queued auto items. A manual clip keeps playing (manual stays as today).
  const stopEarphoneAutoTtsPlayback = useCallback(() => {
    ttsQueueRef.current = keepManualTtsQueueItems(ttsQueueRef.current)
    if (!shouldStopCurrentClipOnEarphoneFallingEdge(currentTtsItemRef.current)) return

    const wasNativeClip = activeNativeTtsPlaybackIdRef.current !== null
    clearTtsWaitTimer()
    clearNativeTtsEventTimer()
    activeNativeTtsPlaybackIdRef.current = null
    activeNativeTtsUtteranceIdRef.current = null
    currentTtsClipSeqRef.current += 1
    currentTtsItemRef.current = null
    isTtsProcessingRef.current = false
    cleanupCurrentAudio()
    if (wasNativeClip) sendNativeTtsStopCommand('earphone_mode_stopped')
    setSpeakingItem(null)
    processTtsQueueRef.current()
  }, [cleanupCurrentAudio, clearNativeTtsEventTimer, clearTtsWaitTimer, sendNativeTtsStopCommand])

  const handleDeleteConversationConfirm = useCallback(async () => {
    if (isDeletingConversation || !conversationId) return
    setIsDeletingConversation(true)

    try {
      if (isSttSessionRunning) {
        try {
          prepareForDeletion()
          await stopRecording({ discardPendingFinalization: true })
          scheduleTtsResumeAfterStopClick()
        } catch {
          // Continue deleting the room even if the native stop path races.
        }
      }

      if (onConversationRemoveRequested) {
        const accepted = await onConversationRemoveRequested()
        if (accepted === false) {
          throw new Error('conversation_remove_not_accepted')
        }
        if (voiceTalkState.joined) closeVoiceTalk()
        manualTtsRequestSeqRef.current += 1
        setPendingManualTtsTarget(null)
        forceStopTtsPlayback('force_reset', { clearSpeakingItem: true })
        // A queued removal can still be rejected. Keep unsent messages in the
        // journal until the list receives the actual deletion acknowledgement.
        clearConversationHistory({ preservePendingDelivery: true })
        setDeleteConversationDialogOpen(false)
        requestCloseMenuPanel()
        toast.success(isMultiMember ? leaveConversationCopy.successToastLabel : deleteConversationCopy.successToastLabel)
        return
      }

      const trackingUserId = getOrCreateTrackingUserId()
      // A multi-member room's row-removal action is "leave" (removes just
      // this caller's membership, see leaveConversationChannel), not
      // "delete" — see the isMultiMember prop doc comment.
      const response = await fetch(
        buildClientApiPath(`/conversations/${conversationId}${isMultiMember ? '/leave' : ''}`),
        {
          method: isMultiMember ? 'POST' : 'DELETE',
          headers: buildTrackingRequestHeaders({
            sessionKey: resolveConversationSessionKey(),
            trackingUserId,
            nativeAppUpdate,
          }),
        },
      )

      if (!response.ok && response.status !== 404) {
        throw new Error(`conversation_delete_failed:${response.status}`)
      }
      // Out of the room is out of its voice talk too.
      if (voiceTalkState.joined) closeVoiceTalk()

      manualTtsRequestSeqRef.current += 1
      setPendingManualTtsTarget(null)
      forceStopTtsPlayback('force_reset', { clearSpeakingItem: true })
      clearConversationHistory()
      setDeleteConversationDialogOpen(false)
      requestCloseMenuPanel()
      // Left or deleted: the system must stop suggesting it in the share sheet.
      postNativeShareTargetRemove(conversationId)
      onConversationDeleted?.()
      toast.success(isMultiMember ? leaveConversationCopy.successToastLabel : deleteConversationCopy.successToastLabel)
    } catch {
      toast.error(isMultiMember ? leaveConversationCopy.errorToastLabel : deleteConversationCopy.errorToastLabel)
    } finally {
      setIsDeletingConversation(false)
    }
  }, [
    clearConversationHistory,
    conversationId,
    deleteConversationCopy.errorToastLabel,
    deleteConversationCopy.successToastLabel,
    forceStopTtsPlayback,
    isDeletingConversation,
    isMultiMember,
    isSttSessionRunning,
    leaveConversationCopy.errorToastLabel,
    leaveConversationCopy.successToastLabel,
    nativeAppUpdate,
    onConversationDeleted,
    onConversationRemoveRequested,
    prepareForDeletion,
    resolveConversationSessionKey,
    requestCloseMenuPanel,
    scheduleTtsResumeAfterStopClick,
    stopRecording,
    voiceTalkState.joined,
  ])

  const handleRenameConversationConfirm = useCallback(async () => {
    if (isRenamingConversation || !conversationId) return

    const normalizedTitle = renameConversationValue.trim()
    if (!normalizedTitle) {
      toast.error(roomManagementCopy.renameEmptyMessage)
      return
    }

    setIsRenamingConversation(true)

    try {
      if (onConversationTitleChange) {
        await onConversationTitleChange(normalizedTitle)
        setDisplayConversationTitle(normalizedTitle)
        setRenameConversationValue(normalizedTitle)
        setRenameConversationDialogOpen(false)
        toast.success(roomManagementCopy.renameSuccessToastLabel)
        return
      }

      const response = await fetch(buildClientApiPath(`/conversations/${conversationId}`), {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...buildTrackingRequestHeaders({
            sessionKey: resolveConversationSessionKey(),
            trackingUserId: getOrCreateTrackingUserId(),
            nativeAppUpdate,
          }),
        },
        body: JSON.stringify({ title: normalizedTitle }),
      })

      if (!response.ok) {
        throw new Error(`conversation_rename_failed:${response.status}`)
      }

      setDisplayConversationTitle(normalizedTitle)
      setRenameConversationValue(normalizedTitle)
      setRenameConversationDialogOpen(false)
      toast.success(roomManagementCopy.renameSuccessToastLabel)
    } catch {
      toast.error(roomManagementCopy.renameErrorToastLabel)
    } finally {
      setIsRenamingConversation(false)
    }
  }, [
    conversationId,
    isRenamingConversation,
    nativeAppUpdate,
    onConversationTitleChange,
    renameConversationValue,
    resolveConversationSessionKey,
    roomManagementCopy.renameEmptyMessage,
    roomManagementCopy.renameErrorToastLabel,
    roomManagementCopy.renameSuccessToastLabel,
  ])

  // Lazily loads the room's current share link (if any) when the
  // management screen is opened, instead of threading shareUrl down as
  // another prop everywhere this component is rendered.
  const { info: openRoomInfo, setInfo: setOpenRoomInfo } = useOpenRoomInfo(conversationId, isPublicRoom && menuOpen)
  const shareStatusWanted = menuOpen && (menuScreen === 'root' || menuScreen === 'conversation-management')
  useEffect(() => {
    if (!shareStatusWanted || !conversationId) return
    let cancelled = false

    void fetch(buildClientApiPath(`/conversations/${conversationId}/share`), {
      method: 'GET',
      cache: 'no-store',
      headers: buildTrackingRequestHeaders({
        sessionKey: resolveConversationSessionKey(),
        trackingUserId: getOrCreateTrackingUserId(),
        nativeAppUpdate,
      }),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`conversation_share_status_failed:${response.status}`)
        return response.json() as Promise<{ shareToken?: unknown; shareEnabled?: unknown; isPublic?: unknown; isVoiceRoom?: unknown; isDuoCall?: unknown; roomCode?: unknown }>
      })
      .then((body) => {
        if (cancelled) return
        const nextShareToken = typeof body.shareToken === 'string' ? body.shareToken : null
        setShareUrl(nextShareToken ? buildConversationShareUrl(window.location.origin, nextShareToken) : null)
        setShareEnabled(body.shareEnabled === true)
        setIsPublicRoom(body.isPublic === true)
        setVoiceRoomId(body.isVoiceRoom === true ? conversationId : null)
        setDuoCallRoomId(body.isDuoCall === true ? conversationId : null)
        setRoomCode(typeof body.roomCode === 'number' ? body.roomCode : null)
      })
      .catch(() => {
        // Leave whatever was already shown — the toggle below surfaces its
        // own error toast on an actual attempted change.
      })

    return () => {
      cancelled = true
    }
  }, [conversationId, shareStatusWanted, nativeAppUpdate, resolveConversationSessionKey])

  const handleToggleShareEnabled = useCallback(async (nextEnabled: boolean) => {
    if (isTogglingSharing || !conversationId) return
    setIsTogglingSharing(true)

    try {
      const response = await fetch(buildClientApiPath(`/conversations/${conversationId}/share`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildTrackingRequestHeaders({
            sessionKey: resolveConversationSessionKey(),
            trackingUserId: getOrCreateTrackingUserId(),
            nativeAppUpdate,
          }),
        },
        body: JSON.stringify({ enabled: nextEnabled }),
      })

      if (!response.ok) {
        throw new Error(`conversation_share_toggle_failed:${response.status}`)
      }

      const body = await response.json() as { shareToken?: unknown; shareEnabled?: unknown }
      const nextShareToken = typeof body.shareToken === 'string' ? body.shareToken : null
      setShareUrl(nextShareToken ? buildConversationShareUrl(window.location.origin, nextShareToken) : null)
      setShareEnabled(body.shareEnabled === true)
      toast.success(nextEnabled ? roomManagementCopy.shareEnabledToastLabel : roomManagementCopy.shareDisabledToastLabel)
    } catch {
      toast.error(roomManagementCopy.shareErrorToastLabel)
    } finally {
      setIsTogglingSharing(false)
    }
  }, [
    conversationId,
    isTogglingSharing,
    nativeAppUpdate,
    resolveConversationSessionKey,
    roomManagementCopy.shareDisabledToastLabel,
    roomManagementCopy.shareEnabledToastLabel,
    roomManagementCopy.shareErrorToastLabel,
  ])

  const handleRefreshShareLink = useCallback(async () => {
    if (isRefreshingShareLink || !conversationId) return
    setIsRefreshingShareLink(true)

    try {
      const response = await fetch(buildClientApiPath(`/conversations/${conversationId}/share`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildTrackingRequestHeaders({
            sessionKey: resolveConversationSessionKey(),
            trackingUserId: getOrCreateTrackingUserId(),
            nativeAppUpdate,
          }),
        },
        body: JSON.stringify({ refresh: true }),
      })

      if (!response.ok) {
        throw new Error(`conversation_share_refresh_failed:${response.status}`)
      }

      const body = await response.json() as { shareToken?: unknown }
      const nextShareToken = typeof body.shareToken === 'string' ? body.shareToken : null
      setShareUrl(nextShareToken ? buildConversationShareUrl(window.location.origin, nextShareToken) : null)
      toast.success(roomManagementCopy.shareRefreshedToastLabel)
    } catch {
      toast.error(roomManagementCopy.shareErrorToastLabel)
    } finally {
      setIsRefreshingShareLink(false)
    }
  }, [
    conversationId,
    isRefreshingShareLink,
    nativeAppUpdate,
    resolveConversationSessionKey,
    roomManagementCopy.shareErrorToastLabel,
    roomManagementCopy.shareRefreshedToastLabel,
  ])

  const liveRoomCopy = useMemo(() => liveRoomsCopy(uiLocale), [uiLocale])

  const handleTogglePublicRoom = useCallback(async (nextPublic: boolean) => {
    if (isTogglingPublic || !conversationId) return
    setIsTogglingPublic(true)
    try {
      const response = await fetch(buildClientApiPath(`/conversations/${conversationId}/visibility`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildTrackingRequestHeaders({
            sessionKey: resolveConversationSessionKey(),
            trackingUserId: getOrCreateTrackingUserId(),
            nativeAppUpdate,
          }),
        },
        body: JSON.stringify({ isPublic: nextPublic }),
      })
      if (!response.ok) throw new Error(`conversation_visibility_failed:${response.status}`)
      const body = await response.json() as { isPublic?: unknown; conversation?: { shareToken?: unknown; shareEnabled?: unknown } }
      setIsPublicRoom(body.isPublic === true)
      const nextShareToken = typeof body.conversation?.shareToken === 'string' ? body.conversation.shareToken : null
      if (nextShareToken) setShareUrl(buildConversationShareUrl(window.location.origin, nextShareToken))
      if (body.conversation?.shareEnabled === true) setShareEnabled(true)
    } catch {
      toast.error(roomManagementCopy.shareErrorToastLabel)
    } finally {
      setIsTogglingPublic(false)
    }
  }, [conversationId, isTogglingPublic, nativeAppUpdate, resolveConversationSessionKey, roomManagementCopy.shareErrorToastLabel])

  const loadJoinRequests = useCallback(async () => {
    if (!conversationId) return
    try {
      const response = await fetch(buildClientApiPath(`/conversations/${conversationId}/join-requests`), { cache: 'no-store' })
      if (!response.ok) return
      const body = await response.json() as { requests?: Array<{ id: string, userId: string, name: string | null, image: string | null }> }
      setJoinRequests(Array.isArray(body.requests) ? body.requests : [])
    } catch {
      // Shown again on the next visit to the screen.
    }
  }, [conversationId])

  useEffect(() => {
    if (menuScreen !== 'conversation-management') return
    void loadJoinRequests()
  }, [loadJoinRequests, menuScreen])

  const handleDecideJoinRequest = useCallback(async (requestId: string, accept: boolean) => {
    if (!conversationId || decidingJoinRequestId) return
    setDecidingJoinRequestId(requestId)
    try {
      const response = await fetch(buildClientApiPath(`/conversations/${conversationId}/join-requests/${requestId}`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accept }),
      })
      const body = await response.json().catch(() => null) as { error?: string } | null
      if (!response.ok) {
        toast.error(body?.error === 'room_full' ? liveRoomCopy.roomFull : liveRoomCopy.joinFailed)
        return
      }
      setJoinRequests((current) => current.filter((request) => request.id !== requestId))
      toast.success(accept ? liveRoomCopy.requestAccepted : liveRoomCopy.requestDeclined)
    } catch {
      toast.error(liveRoomCopy.joinFailed)
    } finally {
      setDecidingJoinRequestId(null)
    }
  }, [conversationId, decidingJoinRequestId, liveRoomCopy.joinFailed, liveRoomCopy.requestAccepted, liveRoomCopy.requestDeclined, liveRoomCopy.roomFull])

  const handleCopyRoomCode = useCallback(async () => {
    const text = formatRoomCode(roomCode)
    if (!text) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
      } else {
        const textarea = document.createElement('textarea')
        textarea.value = text
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.focus()
        textarea.select()
        document.execCommand('copy')
        document.body.removeChild(textarea)
      }
      toast.success(liveRoomCopy.roomNumberCopied)
    } catch {
      toast.error(roomManagementCopy.shareErrorToastLabel)
    }
  }, [liveRoomCopy.roomNumberCopied, roomCode, roomManagementCopy.shareErrorToastLabel])

  // Copies the room's Hash Rush invite link: anyone who opens it plays, on a
  // computer or a phone browser, for as long as this chat room exists.
  const handleCopyHashRushPcLink = useCallback(async () => {
    if (!conversationId || !HASH_RUSH_PAGE_URL || !HASH_RUSH_SERVER) return
    try {
      const response = await fetch(buildClientApiPath(`/conversations/${encodeURIComponent(conversationId)}/hash-rush/invite`), { credentials: 'include', cache: 'no-store' })
      if (!response.ok) throw new Error(String(response.status))
      const { url } = await response.json() as { url?: string }
      if (!url) throw new Error('no_url')
      const link = `${url}?lang=${encodeURIComponent(uiLocale)}`
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link)
      } else {
        const textarea = document.createElement('textarea')
        textarea.value = link
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.focus()
        textarea.select()
        document.execCommand('copy')
        document.body.removeChild(textarea)
      }
      toast.success(liveRoomCopy.hashRushPcLinkCopied)
    } catch {
      toast.error(liveRoomCopy.hashRushPcLinkFailed)
    }
  }, [conversationId, liveRoomCopy.hashRushPcLinkCopied, liveRoomCopy.hashRushPcLinkFailed, uiLocale])

  const handleCopyShareLink = useCallback(async () => {
    if (!shareUrl) return
    const shareText = buildInviteSharedLinkMessage(resolveInviteMessageLocale(uiLocale), shareUrl, ownInviteCode)
    try {
      // navigator.clipboard only exists in a secure context (HTTPS or
      // localhost) — a LAN dev server reached over plain http:// (see
      // CLAUDE.md's iOS local-network testing setup) has no such API at
      // all, so this falls back to the older execCommand copy instead of
      // silently doing nothing.
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText)
      } else {
        const textarea = document.createElement('textarea')
        textarea.value = shareText
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.focus()
        textarea.select()
        document.execCommand('copy')
        document.body.removeChild(textarea)
      }
      toast.success(roomManagementCopy.shareLinkCopiedToastLabel)
    } catch {
      toast.error(roomManagementCopy.shareErrorToastLabel)
    }
  }, [ownInviteCode, roomManagementCopy.shareErrorToastLabel, roomManagementCopy.shareLinkCopiedToastLabel, shareUrl, uiLocale])

  // Stop current playback when sound is disabled.
  useEffect(() => {
    if (isSoundEnabled) return
    const timerId = window.setTimeout(() => {
      forceStopTtsPlayback('mute_or_sound_disabled', { clearSpeakingItem: true })
    }, 0)
    return () => window.clearTimeout(timerId)
  }, [forceStopTtsPlayback, isSoundEnabled])

  const prevEnableAutoTTSRef = useRef(enableAutoTTS)
  useEffect(() => {
    const wasEnabled = prevEnableAutoTTSRef.current
    prevEnableAutoTTSRef.current = enableAutoTTS
    if (enableAutoTTS || !wasEnabled) return
    const timerId = window.setTimeout(() => {
      forceStopTtsPlayback('force_reset', { clearSpeakingItem: true })
    }, 0)
    return () => window.clearTimeout(timerId)
  }, [enableAutoTTS, forceStopTtsPlayback])

  const handlePlayBubbleTts = useCallback(async (
    target: BubbleTtsTarget,
    text: string,
  ) => {
    const normalizedText = text.trim()
    if (!normalizedText) return

    const isSameTargetPending = pendingManualTtsTarget?.playbackKey === target.playbackKey
    const isSameTargetSpeaking = speakingItem?.playbackKey === target.playbackKey
    if (isSameTargetPending || isSameTargetSpeaking) {
      manualTtsRequestSeqRef.current += 1
      manualTtsPendingSeqRef.current = null
      setPendingManualTtsTarget(null)
      forceStopTtsPlayback('force_reset', { clearSpeakingItem: true })
      // Stopping the clip being auto-read lets earphone mode go on with the next.
      scheduleEarphoneAutoReadPump()
      return
    }

    manualTtsRequestSeqRef.current += 1
    const requestSeq = manualTtsRequestSeqRef.current
    // While this is pending, earphone mode holds its next clip; the clip it
    // interrupts (if any) is dropped, and a queued auto item for this very
    // bubble is not read again later.
    manualTtsPendingSeqRef.current = requestSeq
    earphoneAutoReadControllerRef.current?.consumePlaybackKey(target.playbackKey)
    setPendingManualTtsTarget(target)
    forceStopTtsPlayback('force_reset', { clearSpeakingItem: true })

    // Android WebView autoplay 제한: API 호출(async) 전, 유저 제스처 컨텍스트 안에서 audio를 프라이밍
    if (!isLikelyIOSPlatform()) {
      void primeAudioPlayback()
    }

    manualTtsAbortRef.current?.abort()
    const manualAbort = new AbortController()
    manualTtsAbortRef.current = manualAbort
    const audioBlob = await synthesizeBubbleTtsViaApi({
      playbackKey: target.playbackKey,
      text: normalizedText,
      language: target.language,
      signal: manualAbort.signal,
    })
    if (manualTtsAbortRef.current === manualAbort) manualTtsAbortRef.current = null
    if (manualTtsRequestSeqRef.current !== requestSeq) {
      // A newer tap won: stop downloading this one.
      if (isStreamingTtsClip(audioBlob)) audioBlob.cancel()
      return
    }

    manualTtsPendingSeqRef.current = null
    setPendingManualTtsTarget(null)
    if (!audioBlob) {
      toast.error(ttsActionCopy.playbackFailedLabel)
      scheduleEarphoneAutoReadPump()
      return
    }

    ttsQueueRef.current = [{
      playbackKey: target.playbackKey,
      utteranceId: target.utteranceId,
      audioBlob,
      language: target.language,
      kind: target.kind,
      mode: 'manual',
      text: normalizedText,
    }]
    processTtsQueue()
  }, [
    forceStopTtsPlayback,
    pendingManualTtsTarget,
    primeAudioPlayback,
    processTtsQueue,
    scheduleEarphoneAutoReadPump,
    speakingItem,
    synthesizeBubbleTtsViaApi,
    ttsActionCopy.playbackFailedLabel,
  ])

  const handlePlayOriginalBubbleTts = useCallback((utterance: Utterance) => {
    void handlePlayBubbleTts({
      playbackKey: buildOriginalBubblePlaybackKey(utterance.id, utterance.originalLang),
      utteranceId: utterance.id,
      language: utterance.originalLang,
      kind: 'original',
    }, utterance.originalText)
  }, [handlePlayBubbleTts])

  const handlePlayTranslationBubbleTts = useCallback((utterance: Utterance, language: string, text: string) => {
    void handlePlayBubbleTts({
      playbackKey: buildTranslationBubblePlaybackKey(utterance.id, language),
      utteranceId: utterance.id,
      language,
      kind: 'translation',
    }, text)
  }, [handlePlayBubbleTts])

  useEffect(() => {
    return () => {
      manualTtsRequestSeqRef.current += 1
    }
  }, [])

  useEffect(() => {
    if (!enableAutoTTS) return
    const handleVisibilityChange = () => {
      if (document.hidden) return
      resumeTtsPlayback(false)
    }
    const handlePageShow = () => {
      resumeTtsPlayback(false)
    }
    const handleWindowFocus = () => {
      resumeTtsPlayback(false)
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pageshow', handlePageShow)
    window.addEventListener('focus', handleWindowFocus)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pageshow', handlePageShow)
      window.removeEventListener('focus', handleWindowFocus)
    }
  }, [enableAutoTTS, resumeTtsPlayback])

  useEffect(() => {
    const handleUserGesture = () => {
      if (!ttsNeedsUnlockRef.current) return
      resumeTtsPlayback(true)
    }

    window.addEventListener('pointerdown', handleUserGesture, { passive: true })
    window.addEventListener('touchstart', handleUserGesture, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', handleUserGesture)
      window.removeEventListener('touchstart', handleUserGesture)
    }
  }, [resumeTtsPlayback])

  // Keep TTS moving even if a trigger was missed (e.g. race between state commit and inline audio arrival).
  useEffect(() => {
    if (!enableAutoTTS || !isSoundEnabled) return
    const intervalId = window.setInterval(() => {
      if (isTtsProcessingRef.current) return
      if (ttsQueueRef.current.length === 0) return
      processTtsQueue()
    }, 350)
    return () => {
      window.clearInterval(intervalId)
    }
  }, [enableAutoTTS, isSoundEnabled, processTtsQueue])

  useEffect(() => {
    return () => {
      forceStopTtsPlayback('component_unmount')
      ttsAudioContextRef.current?.close()
      ttsAudioContextRef.current = null
      ttsGainNodeRef.current = null
    }
  }, [forceStopTtsPlayback])

  const handleToggleSelectedLanguage = useCallback((code: string) => {
    const normalizedCode = canonicalizeSttLanguageCode(code)
    if (!normalizedCode) return
    // Add/remove decisions read the caller's OWN picks, not the room union —
    // tapping a language that's only checked because another member picked
    // it should add the caller as a co-picker, never remove it from the room.
    const currentOwnLanguages = ownSelectedLanguagesRef.current
    const isOwnSelected = currentOwnLanguages.includes(normalizedCode)
    const nextOwnLanguages = isOwnSelected
      ? currentOwnLanguages.filter(c => c !== normalizedCode)
      : [...currentOwnLanguages, normalizedCode]
    ownSelectedLanguagesRef.current = nextOwnLanguages
    selectedLanguagesChangePendingRef.current = true
    setOwnSelectedLanguages(nextOwnLanguages)

    // Optimistically keep the displayed union (what's checked, and what
    // drives translation targets) in sync with the caller's own edit: adding
    // always adds to the union; removing only drops from the union if no
    // OTHER member still holds it — solo rooms have no other member, so this
    // reduces to the old "remove == remove" behavior exactly.
    const currentUnion = selectedLanguagesRef.current
    const otherHolders = (selectedLanguagesAttributionRef.current[normalizedCode] ?? [])
      .filter((memberId) => memberId !== viewerUserId)
    const nextUnion = resolveLanguageSelectorUnionAfterOwnLanguagesChange({
      previousUnion: currentUnion,
      previousAttribution: selectedLanguagesAttributionRef.current,
      viewerUserId,
      previousOwnSelectedLanguages: currentOwnLanguages,
      nextOwnSelectedLanguages: nextOwnLanguages,
    })
    selectedLanguagesRef.current = nextUnion
    setSelectedLanguages(nextUnion)

    // The per-language "who picked this" avatar badge reads this attribution
    // map — without updating it here too, the viewer's own avatar wouldn't
    // appear next to a language they just picked until the next full
    // hydration from the server.
    if (viewerUserId) {
      const currentAttribution = selectedLanguagesAttributionRef.current
      const nextAttribution = { ...currentAttribution }
      if (!isOwnSelected) {
        nextAttribution[normalizedCode] = [...otherHolders, viewerUserId]
      } else if (otherHolders.length > 0) {
        nextAttribution[normalizedCode] = otherHolders
      } else {
        delete nextAttribution[normalizedCode]
      }
      selectedLanguagesAttributionRef.current = nextAttribution
      setSelectedLanguagesAttribution(nextAttribution)
    }
  }, [viewerUserId])

  const micPointerActivationRef = useRef(false)
  const suppressMicClickUntilRef = useRef(0)
  const startPreparationInFlightRef = useRef(false)
  const handleMicPointerDown = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault()
    // A new press: a duplicate click still owed to the previous one no longer matters.
    suppressMicClickUntilRef.current = 0
    if (event.button === 0) {
      micPointerActivationRef.current = true
    }
    if (!enableAutoTTS || isActive) return
    void primeAudioPlayback()
  }, [enableAutoTTS, isActive, primeAudioPlayback])

  const [isPreparingStart, setIsPreparingStart] = useState(false)
  const showConnectingOverlay = isPreparingStart || isConnecting || isAutoReconnecting

  const handleStartRecording = useCallback(async () => {
    if (isLimitReached) {
      onLimitReached?.()
      return
    }
    if (isSttSessionRunning || isPreparingStart || startPreparationInFlightRef.current) return

    startPreparationInFlightRef.current = true
    setIsPreparingStart(true)
    try {
      const startPreparation = await onStartRecordingRequested?.()
      if (startPreparation?.switchedFromLiveConversation) {
        showFloatingToast(switchLiveRoomToastLabel)
      }

      let primeAudioPromise: Promise<boolean> | null = null
      if (enableAutoTTS) {
        // Do not block STT start on iOS/WebView audio priming.
        // HTMLMediaElement.play() may stay pending until a later user gesture,
        // which makes the room look "stuck" in connecting even though STT has
        // not started yet. Prime in the background and let STT start first.
        primeAudioPromise = primeAudioPlayback()
      }
      await startRecording()
      if (primeAudioPromise) {
        void primeAudioPromise.then((ok) => {
          if (!ok) {
            ttsNeedsUnlockRef.current = true
          }
        })
      }
    } finally {
      startPreparationInFlightRef.current = false
      setIsPreparingStart(false)
    }
  }, [
    enableAutoTTS,
    isLimitReached,
    isPreparingStart,
    isSttSessionRunning,
    onLimitReached,
    onStartRecordingRequested,
    primeAudioPlayback,
    startRecording,
    showFloatingToast,
    switchLiveRoomToastLabel,
  ])

  const handleStopRecording = useCallback(async (options?: { deferRunningStateChange?: boolean, discardPendingFinalization?: boolean, forceNativeStop?: boolean, stopSource?: SttStopSource }) => {
    if (!isSttSessionRunning && options?.forceNativeStop !== true) return
    if (options?.deferRunningStateChange !== true) {
      onSttSessionRunningChange?.(false)
    }
    await stopRecording({
      discardPendingFinalization: options?.discardPendingFinalization,
      forceNativeStop: options?.forceNativeStop,
      stopSource: options?.stopSource,
    })
    if (options?.deferRunningStateChange === true) {
      onSttSessionRunningChange?.(false)
    }
    scheduleTtsResumeAfterStopClick()
  }, [isSttSessionRunning, onSttSessionRunningChange, scheduleTtsResumeAfterStopClick, stopRecording])

  // The capture source is fixed when a session starts. When it changes under a
  // running session (picked in the notice, or earphone mode turned off), end
  // that session so the next Start captures what the room now says it does.
  const appliedSttCaptureSourceRef = useRef(sttCaptureSource)
  useEffect(() => {
    if (appliedSttCaptureSourceRef.current === sttCaptureSource) return
    appliedSttCaptureSourceRef.current = sttCaptureSource
    if (isSttSessionRunning) void handleStopRecording()
  }, [handleStopRecording, isSttSessionRunning, sttCaptureSource])

  // Once per earphone connection, when STT listens with them in (started with
  // them in, or they went in while listening), one modal: the phone's
  // microphone still listens (Change to pick the earphones'), and, when the
  // microphone alone is listening, whether to translate this device's sound
  // now that other apps play in the earphones only. Both start on the last
  // answer.
  const [earphoneCaptureNoticeOpen, setEarphoneCaptureNoticeOpen] = useState(false)
  const [earphoneCaptureNoticeParts, setEarphoneCaptureNoticeParts] = useState({
    showMicrophone: false,
    showCaptureSource: false,
    initialSource: 'microphone' as 'microphone' | 'device_audio',
  })
  const earphoneListeningNoticeAskedRef = useRef(false)
  // Set when that question switched a running session: listen again once the
  // old session is gone.
  const captureSourceRestartPendingRef = useRef(false)
  useEffect(() => {
    if (!nativeAudioRoute.earphonesConnected) {
      // Earphones out: the next connection asks again, and the answer given
      // for this one (this device's sound) ends with it.
      earphoneListeningNoticeAskedRef.current = false
      setEarphoneCaptureNoticeOpen(false)
      if (getDeviceAudioOptInSnapshot()) setDeviceAudioOptIn(false)
      return
    }
    if (earphoneCaptureNoticeOpen || earphoneModeNoticeOpen || screenCaptureNoticeOpen) return
    // The speak trial listens to the mic only: no "mic or this device's sound" question.
    if (trialSpeechLength) return
    const notice = resolveEarphoneListeningNotice({
      visible: isVisible,
      earphonesConnected: nativeAudioRoute.earphonesConnected,
      sessionRunning: isSttSessionRunning,
      askedThisConnection: earphoneListeningNoticeAskedRef.current,
      microphoneChoiceCapable: nativeEarphoneMicrophoneCapable,
      deviceAudioSupported: nativeDeviceAudioSupported,
      captureSource: sttCaptureSource,
    })
    if (!notice.open) return
    earphoneListeningNoticeAskedRef.current = true
    setEarphoneCaptureNoticeParts({
      showMicrophone: notice.showMicrophone,
      showCaptureSource: notice.showCaptureSource,
      initialSource: readEarphoneCaptureSourceAnswer(),
    })
    setEarphoneCaptureNoticeOpen(true)
  }, [
    earphoneCaptureNoticeOpen,
    earphoneModeNoticeOpen,
    isSttSessionRunning,
    isVisible,
    nativeAudioRoute.earphonesConnected,
    nativeDeviceAudioSupported,
    nativeEarphoneMicrophoneCapable,
    screenCaptureNoticeOpen,
    sttCaptureSource,
    trialSpeechLength,
  ])

  const confirmEarphoneCaptureNotice = useCallback(({ source, microphonePick }: EarphoneListeningNoticeResult) => {
    setEarphoneCaptureNoticeOpen(false)
    if (earphoneCaptureNoticeParts.showMicrophone && microphonePick !== (earphoneMicrophonePick ?? 'phone')) {
      writeEarphoneMicrophonePick(microphonePick)
    }
    if (earphoneCaptureNoticeParts.showCaptureSource) writeEarphoneCaptureSourceAnswer(source)
    if (source !== 'device_audio') return
    // This question is the warning: Start goes straight to the system prompt.
    screenCaptureNoticeAcknowledgedRef.current = true
    captureSourceRestartPendingRef.current = isSttSessionRunning
    setSttCaptureSourcePick('device_audio')
    setDeviceAudioOptIn(true)
  }, [earphoneCaptureNoticeParts.showCaptureSource, earphoneCaptureNoticeParts.showMicrophone, earphoneMicrophonePick, isSttSessionRunning])

  const dismissEarphoneCaptureNotice = useCallback(() => {
    setEarphoneCaptureNoticeOpen(false)
  }, [])

  useEffect(() => {
    if (!captureSourceRestartPendingRef.current) return
    if (sttCaptureSource !== 'device_audio') return
    if (isSttSessionRunning || isConnecting || isPreparingStart) return
    captureSourceRestartPendingRef.current = false
    void handleStartRecording()
  }, [handleStartRecording, isConnecting, isPreparingStart, isSttSessionRunning, sttCaptureSource])

  // ── Sentence length ───────────────────────────────────────────────────
  // One five-level scale (see @/lib/speech-length) stands for the two speech split
  // settings, in the room settings and on the first-run card. A new user (no
  // split ever chosen) starts on the default level before the room first
  // listens, then sees the scale after a few finished bubbles
  // (SPEECH_LENGTH_CARD_AFTER_BUBBLES).
  // Both settings are fixed when a session starts, so a level picked while
  // listening ends the session and starts a new one.
  const firstRunCopy = useMemo(() => resolveFirstRunCopy(uiLocale), [uiLocale])
  const [speechLengthCardOpen, setSpeechLengthCardOpen] = useState(false)
  const [isApplyingSpeechLength, setIsApplyingSpeechLength] = useState(false)
  const speechLengthRestartPendingRef = useRef(false)
  const speechLengthIntroDoneRef = useRef(false)
  const speechLengthDefaultAppliedRef = useRef(false)
  const onFirstSpeakCompletedRef = useRef(onFirstSpeakCompleted)
  onFirstSpeakCompletedRef.current = onFirstSpeakCompleted

  // A level, or the "Set it myself" controls (any mode, step or silence).
  const applySpeechSplitPreferences = useCallback((preferences: SpeechLengthPreferences | CustomSpeechSplit) => {
    const nextPreferences = commitLocalAccountPreferences({
      ...latestAccountPreferencesRef.current,
      ...preferences,
    })
    setSttSegmentationMode(preferences.sttSegmentationMode)
    if ('sonioxEndpointTuningStep' in preferences && typeof preferences.sonioxEndpointTuningStep === 'number') {
      setSonioxEndpointTuningStep(preferences.sonioxEndpointTuningStep)
    }
    if ('sonioxManualFinalizeSilenceMs' in preferences && typeof preferences.sonioxManualFinalizeSilenceMs === 'number') {
      setSonioxManualFinalizeSilenceMs(preferences.sonioxManualFinalizeSilenceMs)
    }
    clearAccountPreferencesSyncTimer()
    syncAccountPreferencesOverride(nextPreferences)
  }, [clearAccountPreferencesSyncTimer, commitLocalAccountPreferences, syncAccountPreferencesOverride])
  const applySpeechLengthPreferences = useCallback((level: SpeechLengthLevel) => {
    applySpeechSplitPreferences(resolveSpeechLengthPreferences(level))
  }, [applySpeechSplitPreferences])

  useEffect(() => {
    if (!trialSpeechLength) return
    const preferences = resolveSpeechLengthPreferences(trialSpeechLength)
    setSttSegmentationMode(preferences.sttSegmentationMode)
    if (preferences.sttSegmentationMode === 'end') setSonioxEndpointTuningStep(preferences.sonioxEndpointTuningStep)
    else setSonioxManualFinalizeSilenceMs(preferences.sonioxManualFinalizeSilenceMs)
  }, [trialSpeechLength])

  useEffect(() => {
    if (!speechLengthIntro || speechLengthDefaultAppliedRef.current) return
    // Wait for the account's saved settings: an existing account signing in
    // on a new device has a speech split this device has not loaded yet.
    if (!isStorageHydrated || accountPreferencesHydratedGeneration === 0) return
    speechLengthDefaultAppliedRef.current = true
    setIntroSettingsApplied(true)
    // Someone who already chose a speech split keeps it.
    if (sttSegmentationMode !== null) return
    applySpeechLengthPreferences(DEFAULT_SPEECH_LENGTH_LEVEL)
  }, [accountPreferencesHydratedGeneration, applySpeechLengthPreferences, isStorageHydrated, speechLengthIntro, sttSegmentationMode])

  // The first room starts listening on open, usually before the account's
  // settings arrive; the split is fixed per session, so that session would
  // keep the server default. Its start waits for the length above (one render
  // later, so the start sees the new settings), or 4 s at most.
  const [introSettingsApplied, setIntroSettingsApplied] = useState(false)
  const [introStartQueued, setIntroStartQueued] = useState(false)
  useEffect(() => {
    if (!introStartQueued) return
    if (introSettingsApplied) {
      setIntroStartQueued(false)
      void handleStartRecording()
      return
    }
    const fallback = window.setTimeout(() => {
      setIntroStartQueued(false)
      void handleStartRecording()
    }, 4000)
    return () => window.clearTimeout(fallback)
  }, [handleStartRecording, introSettingsApplied, introStartQueued])

  // Bubbles already in the room when it first listens (a welcome message, an
  // earlier conversation) do not count. A bubble still being spoken is not in
  // `utterances` yet, so a new id here is a finished bubble; its translation
  // may still be on the way. The first new bubble completes the first run
  // (which turns `speechLengthIntro` off upstream); the length card waits for
  // a few more, so the person has seen some translations before choosing.
  const speechLengthBaselineIdsRef = useRef<Set<string> | null>(null)
  const speechLengthIntroSeenRef = useRef(false)
  const firstSpeakReportedRef = useRef(false)
  if (speechLengthIntro) speechLengthIntroSeenRef.current = true
  useEffect(() => {
    if (!speechLengthIntroSeenRef.current || speechLengthIntroDoneRef.current || !isVisible) return
    const bubbleIds = utterances
      .filter((utterance) => !utterance.recalled && !utterance.image && !utterance.voiceMessage && Boolean(utterance.originalText?.trim()))
      .map((utterance) => utterance.id)
    if (speechLengthBaselineIdsRef.current === null) {
      if (isSttSessionRunning) speechLengthBaselineIdsRef.current = new Set(bubbleIds)
      return
    }
    const baseline = speechLengthBaselineIdsRef.current
    const newBubbles = bubbleIds.filter((id) => !baseline.has(id)).length
    if (newBubbles === 0) return
    if (!firstSpeakReportedRef.current) {
      firstSpeakReportedRef.current = true
      onFirstSpeakCompletedRef.current?.()
    }
    if (!shouldShowSpeechLengthCard(newBubbles)) return
    speechLengthIntroDoneRef.current = true
    setSpeechLengthCardOpen(true)
    captureMingleClientEvent('mingle_first_run_step', { step: 'length_shown', bubbles: newBubbles })
  }, [isSttSessionRunning, isVisible, speechLengthIntro, utterances])

  const speechLengthSettings = {
    sttSegmentationMode: sttSegmentationMode ?? DEFAULT_STT_SEGMENTATION_MODE,
    sonioxEndpointTuningStep,
    sonioxManualFinalizeSilenceMs,
  }
  const selectedSpeechLengthLevel = matchSpeechLengthLevel(speechLengthSettings)
  // A setting from before the scale sits near a level without being it; picking
  // that level then still has something to apply.
  const isSpeechLengthLevelExact = isExactSpeechLengthLevel(selectedSpeechLengthLevel, speechLengthSettings)

  const handleSpeechLengthClose = useCallback(() => {
    setSpeechLengthCardOpen(false)
    captureMingleClientEvent('mingle_first_run_step', { step: 'length_closed' })
  }, [])

  const handleSpeechLengthSelect = useCallback(async (level: SpeechLengthLevel, source: 'card' | 'settings') => {
    if (isApplyingSpeechLength) return
    captureMingleClientEvent('mingle_first_run_step', {
      step: source === 'card' ? 'length_chosen' : 'length_changed_in_settings',
      level,
    })
    if (source === 'card') setSpeechLengthCardOpen(false)
    if (level === selectedSpeechLengthLevel && isSpeechLengthLevelExact) return
    setIsApplyingSpeechLength(true)
    try {
      const wasRunning = isSttSessionRunning
      if (wasRunning) await handleStopRecording()
      applySpeechLengthPreferences(level)
      speechLengthRestartPendingRef.current = wasRunning
      if (source === 'card') showFloatingToast(firstRunCopy.lengthApplied)
    } finally {
      setIsApplyingSpeechLength(false)
    }
  }, [
    applySpeechLengthPreferences,
    firstRunCopy.lengthApplied,
    handleStopRecording,
    isApplyingSpeechLength,
    isSpeechLengthLevelExact,
    isSttSessionRunning,
    selectedSpeechLengthLevel,
    showFloatingToast,
  ])

  // The "More" page: all five levels, and below them the two underlying
  // settings (automatic detection step, silence time). Those follow the level
  // and stay locked until "Set it myself" is turned on; a setting that is no
  // level's (saved before the scale, or set by hand) opens with it on.
  const [speechLengthCustom, setSpeechLengthCustom] = useState(false)
  const [speechSplitDraft, setSpeechSplitDraft] = useState<{ step?: number; silenceMs?: number } | null>(null)
  const isSpeechLengthLevelExactRef = useRef(isSpeechLengthLevelExact)
  isSpeechLengthLevelExactRef.current = isSpeechLengthLevelExact
  useEffect(() => {
    if (menuScreen !== 'speech-length') return
    setSpeechLengthCustom(!isSpeechLengthLevelExactRef.current)
    setSpeechSplitDraft(null)
  }, [menuScreen])

  const handleSpeechLengthMorePress = useCallback(() => {
    if (!menuOpen || menuScreen === 'speech-length') return
    pushMenuHistoryEntry(menuScreen === 'voice-settings' ? 3 : 2, 'speech-length')
  }, [menuOpen, menuScreen, pushMenuHistoryEntry])

  const handleCustomSpeechSplitCommit = useCallback(async (preferences: CustomSpeechSplit) => {
    setSpeechSplitDraft(null)
    if (isApplyingSpeechLength) return
    const unchanged = preferences.sttSegmentationMode === (sttSegmentationMode ?? DEFAULT_STT_SEGMENTATION_MODE)
      && (preferences.sonioxEndpointTuningStep ?? sonioxEndpointTuningStep) === sonioxEndpointTuningStep
      && (preferences.sonioxManualFinalizeSilenceMs ?? sonioxManualFinalizeSilenceMs) === sonioxManualFinalizeSilenceMs
    if (unchanged) return
    captureMingleClientEvent('mingle_first_run_step', { step: 'length_custom_set', mode: preferences.sttSegmentationMode })
    setIsApplyingSpeechLength(true)
    try {
      const wasRunning = isSttSessionRunning
      if (wasRunning) await handleStopRecording()
      applySpeechSplitPreferences(preferences)
      speechLengthRestartPendingRef.current = wasRunning
    } finally {
      setIsApplyingSpeechLength(false)
    }
  }, [applySpeechSplitPreferences, handleStopRecording, isApplyingSpeechLength, isSttSessionRunning, sonioxEndpointTuningStep, sonioxManualFinalizeSilenceMs, sttSegmentationMode])

  const handleSpeechLengthCustomToggle = useCallback((next: boolean) => {
    setSpeechLengthCustom(next)
    setSpeechSplitDraft(null)
    // Turning it off puts a hand-made setting back on the nearest level.
    if (!next && !isSpeechLengthLevelExact) void handleSpeechLengthSelect(selectedSpeechLengthLevel, 'settings')
  }, [handleSpeechLengthSelect, isSpeechLengthLevelExact, selectedSpeechLengthLevel])

  // Listen again once the stopped session is gone and the new setting is in.
  useEffect(() => {
    if (!speechLengthRestartPendingRef.current || isApplyingSpeechLength) return
    if (isSttSessionRunning || isConnecting || isPreparingStart) return
    speechLengthRestartPendingRef.current = false
    void handleStartRecording()
  }, [handleStartRecording, isApplyingSpeechLength, isConnecting, isPreparingStart, isSttSessionRunning, sonioxEndpointTuningStep, sonioxManualFinalizeSilenceMs, sttSegmentationMode])

  useEffect(() => {
    if (!isVisible) setSpeechLengthCardOpen(false)
  }, [isVisible])

  const micButtonRef = useRef<HTMLButtonElement | null>(null)
  const micPressPendingTimerRef = useRef<number | null>(null)
  const performMicAction = useCallback((source: SttStopSource) => {
    // Locked in a voice talk: the call starts and stops speech-to-text itself.
    if (voiceTalkState.joined) return
    const shouldStopConnectingSession = isConnecting
      && (!isNativeAppRuntime || isNativeSttSessionOwner)
    if (isSttSessionRunning || shouldStopConnectingSession) {
      // A missed native `ready` event can leave the hook in connecting while
      // the native recorder is already active. Keep the control recoverable by
      // allowing the user to cancel that session instead of disabling it.
      void handleStopRecording({ forceNativeStop: !isSttSessionRunning, stopSource: source })
      return
    }
    if (
      sttCaptureSource === 'device_audio'
      && !screenCaptureNoticeAcknowledgedRef.current
      && !readScreenCaptureNoticeDismissed()
    ) {
      setScreenCaptureNoticeDontShowAgain(true)
      // Start opens the system screen prompt: say so first.
      setScreenCaptureNoticeOpen(true)
      return
    }
    // The next render can be over a second away on a slow phone (Galaxy S9),
    // and Start looked untouched that long: the button itself shows the press
    // now, until the render draws the connecting look (or nothing came of it).
    const micButton = micButtonRef.current
    if (micButton) {
      micButton.dataset.pressPending = '1'
      if (micPressPendingTimerRef.current !== null) window.clearTimeout(micPressPendingTimerRef.current)
      micPressPendingTimerRef.current = window.setTimeout(() => {
        micPressPendingTimerRef.current = null
        delete micButton.dataset.pressPending
      }, MIC_PRESS_PENDING_MAX_MS)
    }
    void handleStartRecording()
  }, [handleStartRecording, handleStopRecording, isConnecting, isNativeAppRuntime, isNativeSttSessionOwner, isSttSessionRunning, sttCaptureSource, voiceTalkState.joined])
  useEffect(() => {
    if (!showConnectingOverlay && !isSttSessionRunning) return
    if (micPressPendingTimerRef.current !== null) window.clearTimeout(micPressPendingTimerRef.current)
    micPressPendingTimerRef.current = null
    if (micButtonRef.current) delete micButtonRef.current.dataset.pressPending
  }, [isSttSessionRunning, showConnectingOverlay])
  useEffect(() => () => {
    if (micPressPendingTimerRef.current !== null) window.clearTimeout(micPressPendingTimerRef.current)
  }, [])

  // The language this viewer speaks in a call, and the call as a message
  // bubble needs it (the "started a voice talk" message's Join button).
  const voiceTalkLang = ((speechLanguages[0] || ownSelectedLanguages[0] || uiLocale || 'en').split('-')[0] || 'en').toLowerCase()
  // A voice room is always in a voice talk (owner, 2026-11-25): entering one
  // joins its call at once, starting it when nobody is in it, without the
  // "start a voice talk?" question or a join button.
  // Owner, 2026-12-09: by any way in (the voice tab, the chat list, a link),
  // and each time the room is opened, not once per screen: the room screen
  // stays mounted behind the list, so a voice room opened a second time showed
  // "nobody here" with a join button and no sound. The others are heard at
  // once; speaking still takes a seat on the stage.
  const voiceRoomEntryJoinedRef = useRef<string | null>(null)
  useEffect(() => {
    if (!isVisible) voiceRoomEntryJoinedRef.current = null
  }, [isVisible])
  useEffect(() => {
    if (headerMode !== 'conversation' || !conversationId || !voiceTalkAvailable || !isVisible) return
    if (voiceRoomEntryJoinedRef.current === conversationId) return
    // The mark is used up either way, so it never joins a later open of another room.
    const fromVoiceTab = takeVoiceRoomEntry(conversationId)
    if (!fromVoiceTab && !alwaysInVoiceTalk && !isVoiceRoom) return
    voiceRoomEntryJoinedRef.current = conversationId
    // The tab lists voice rooms only: the stage shows without waiting for the room's record.
    setVoiceRoomId(conversationId)
    if (voiceTalkState.joined) return
    joinVoiceTalk({ conversationId, title: shownConversationTitle || undefined, lang: voiceTalkLang })
  }, [alwaysInVoiceTalk, conversationId, shownConversationTitle, headerMode, isVisible, isVoiceRoom, voiceTalkAvailable, voiceTalkLang, voiceTalkState.joined])
  // While this phone joins, the room's status does not call the call live yet:
  // the announcement the join just left is that call (voice-call-message.ts).
  const joiningVoiceCallId = useMemo(() => {
    if (!voiceTalkState.joined || voiceTalkState.callId) return null
    const announcements: Array<{ callId: string, createdAtMs: number | null }> = []
    for (const utterance of utterances) {
      const voiceCall = utterance.recalled ? null : voiceCallMessageOf(utterance)
      if (voiceCall && !voiceCall.ended) announcements.push({ callId: voiceCall.callId, createdAtMs: utterance.createdAtMs ?? null })
    }
    return resolveJoiningVoiceCallId({
      joined: voiceTalkState.joined,
      liveCallId: voiceTalkState.callId,
      joinStartedAtMs: voiceTalkJoinStartedAtMs,
      announcements,
    })
  }, [utterances, voiceTalkJoinStartedAtMs, voiceTalkState.callId, voiceTalkState.joined])
  // A call that starts or ends leaves a message, and the push that brings it
  // can be lost: the room looks for it itself until it is there.
  const lastVoiceCallIdRef = useRef<string | null>(null)
  const { callId: liveVoiceCallId, callStartedAtMs: liveVoiceCallStartedAtMs } = voiceTalkState
  useEffect(() => {
    const previousCallId = lastVoiceCallIdRef.current
    lastVoiceCallIdRef.current = liveVoiceCallId
    // No such message in a 1:1 call from a post or the always-open room, and no end in a voice room.
    if (headerMode !== 'conversation' || isDuoCall || alwaysInVoiceTalk || (isVoiceRoom && !liveVoiceCallId)) return
    const awaited = awaitedVoiceCallMessageId({
      previousCallId,
      call: liveVoiceCallId ? { id: liveVoiceCallId, startedAtMs: liveVoiceCallStartedAtMs } : null,
      now: Date.now(),
    })
    if (!awaited) return
    const timers = VOICE_CALL_MESSAGE_CHECKS_MS.map((delay) => window.setTimeout(() => {
      if (!utterancesRef.current.some((utterance) => utterance.id === awaited)) void refreshConversationMessages('push')
    }, delay))
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [alwaysInVoiceTalk, headerMode, isDuoCall, isVoiceRoom, liveVoiceCallId, liveVoiceCallStartedAtMs, refreshConversationMessages])
  const voiceTalkRoom = useMemo<VoiceTalkRoomState | null>(() => (
    headerMode === 'conversation' && conversationId && voiceTalkAvailable
      ? {
          liveCallId: voiceTalkState.callId ?? joiningVoiceCallId,
          joined: voiceTalkState.joined,
          participants: voiceTalkParticipants,
          join: () => joinVoiceTalk({ conversationId, title: shownConversationTitle || undefined, lang: voiceTalkLang }),
        }
      : null
  ), [conversationId, shownConversationTitle, headerMode, joiningVoiceCallId, voiceTalkAvailable, voiceTalkLang, voiceTalkParticipants, voiceTalkState.callId, voiceTalkState.joined])

  // A voice talk takes over the room's speech-to-text and read-aloud.
  // - While this phone is in a call, the Start/Stop button and the speaker
  //   button are locked. Speech-to-text that was running stops on joining.
  // - The panel has the two switches: the mic (the voice sent into the call)
  //   and interpret (captions and the interpreted voice of the others).
  // - Interpretation runs on the server (mingle-voice-agent): while someone
  //   in the call has it on, the interpreter writes each speaker down from
  //   the call audio, saves each line as a caption only the people with it
  //   on read (src/lib/voice-caption.ts), and reads translations on a
  //   language track of the call that only they listen to. No phone runs
  //   speech-to-text for the call, and a translation read aloud is call
  //   audio, so the echo canceller keeps it out of the microphone.
  // - The app owns the call and its mic: they go on while the room screen is
  //   closed and in the background, until the app quits. This screen only
  //   switches the mic when the viewer presses the button, and otherwise
  //   shows what the app reports, so coming back to the room never turns a
  //   muted mic back on. Writing down runs while this room screen is open.
  const handleVoiceTalkListenOnlyChange = useCallback((listenOnly: boolean) => {
    setVoiceTalkListenOnly(listenOnly)
    setVoiceTalkMic(resolveVoiceTalkMic({ listenOnly }))
  }, [])
  // A new call starts with the mic on (the app turns it on when it connects).
  useEffect(() => {
    if (voiceTalkState.joined) return
    setVoiceTalkListenOnly(false)
    setVoiceTalkInterpretOn(false)
    setVoiceTalkListenOn(false)
  }, [voiceTalkState.joined])

  // A press shows at once, and the app's next reports are not allowed to flip
  // it back while the app is still applying it (the reports run ahead of the
  // press: the button flashed off and on, as Start once did). A report that
  // agrees, or one after a few seconds, is the truth again.
  const voiceTalkPressedRef = useRef<{ interpretOn?: { value: boolean, until: number }, listenOn?: { value: boolean, until: number } }>({})
  const handleVoiceTalkInterpretSync = useCallback((state: { interpretOn: boolean, listenOn: boolean }) => {
    const pressed = voiceTalkPressedRef.current
    const now = Date.now()
    for (const key of ['interpretOn', 'listenOn'] as const) {
      const press = pressed[key]
      if (press && (press.value === state[key] || now > press.until)) delete pressed[key]
    }
    if (!pressed.interpretOn) setVoiceTalkInterpretOn(state.interpretOn)
    if (!pressed.listenOn) setVoiceTalkListenOn(state.listenOn)
  }, [])

  const handleVoiceTalkListenChange = useCallback((on: boolean) => {
    voiceTalkPressedRef.current.listenOn = { value: on, until: Date.now() + 3000 }
    setVoiceTalkListenOn(on)
    setVoiceTalkListen(on)
    if (on) setVoiceTalkListenNoticeOpen(true)
    showCoinRateToast('voice_listen', on, uiLocale)
  }, [uiLocale])

  // The app reads aloud unless told not to: a call just joined is told.
  const handleVoiceTalkListenDefaultOff = useCallback(() => {
    voiceTalkPressedRef.current.listenOn = { value: false, until: Date.now() + 3000 }
    setVoiceTalkListenOn(false)
    setVoiceTalkListen(false)
  }, [])

  const handleVoiceTalkInterpretChange = useCallback((on: boolean, options?: { auto?: boolean }) => {
    voiceTalkPressedRef.current.interpretOn = { value: on, until: Date.now() + 3000 }
    setVoiceTalkInterpretOn(on)
    if (!on) showCoinRateToast('voice_caption', false, uiLocale)
    if (!conversationId) return
    // Switched by hand before the default was due: the default never comes.
    if (!options?.auto) takeVoiceTalkDefault('translate', conversationId)
    void setVoiceTalkInterpret(conversationId, on).then((accepted) => {
      if (accepted) {
        // It is on and paid from here, by hand or by itself. Not when it was switched off meanwhile.
        if (on && voiceTalkPressedRef.current.interpretOn?.value !== false) showCoinRateToast('voice_caption', true, uiLocale)
        return
      }
      // The server refused: no Hash. Back off, and say why.
      voiceTalkPressedRef.current.interpretOn = { value: false, until: Date.now() + 3000 }
      setVoiceTalkInterpretOn(false)
      if (!options?.auto) notifyCoinsExhausted({ userInitiated: true })
    })
  }, [conversationId, uiLocale])

  // The room's own speech-to-text does not run in a call: one that was on
  // stops on joining (and Start stays locked until the call ends).
  const voiceTalkJoinedRef = useRef(false)
  useEffect(() => {
    voiceTalkJoinedRef.current = voiceTalkState.joined
    if (voiceTalkState.joined && isSttSessionRunning) void handleStopRecording()
  }, [handleStopRecording, isSttSessionRunning, voiceTalkState.joined])

  const confirmScreenCaptureNotice = useCallback(() => {
    screenCaptureNoticeAcknowledgedRef.current = true
    if (screenCaptureNoticeDontShowAgain) writeScreenCaptureNoticeDismissed()
    setScreenCaptureNoticeOpen(false)
    void handleStartRecording()
  }, [handleStartRecording, screenCaptureNoticeDontShowAgain])

  const cancelScreenCaptureNotice = useCallback(() => {
    setScreenCaptureNoticeOpen(false)
  }, [])

  const handleMicClick = useCallback(() => {
    micPointerActivationRef.current = false
    if (Date.now() < suppressMicClickUntilRef.current) {
      suppressMicClickUntilRef.current = 0
      return
    }
    performMicAction('mic_click')
  }, [performMicAction])

  const handleMicPointerUp = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!micPointerActivationRef.current) return
    micPointerActivationRef.current = false
    event.preventDefault()
    // Some Android WebViews still dispatch a compatibility click after the
    // pointer sequence even though pointerdown prevented focus movement.
    // Activate on pointerup and suppress only that duplicate click. The toggle
    // itself can keep a slow phone's main thread busy for over a second, so the
    // click may arrive late: with a 500 ms window it slipped through and
    // toggled the mic back (QA 2026-11-29, Galaxy S9: Stop restarted listening,
    // Start stopped again). The next press clears the window.
    suppressMicClickUntilRef.current = Date.now() + MIC_DUPLICATE_CLICK_WINDOW_MS
    performMicAction('mic_pointerup')
  }, [performMicAction])

  const handleMicPointerCancel = useCallback(() => {
    micPointerActivationRef.current = false
  }, [])

  const handleToggleComposer = useCallback(() => {
    // Over the Hash Rush game the switch is the game's own: keyboard or Start.
    // The input mode kept for the room stays as it is.
    if (hashRushGameChatShown) {
      const nextMode = hashRushGameChatMode === 'text' ? 'voice' : 'text'
      composerFocusRequestedRef.current = nextMode === 'text'
      if (nextMode === 'voice') composerTextareaRef.current?.blur()
      setHashRushGameChatMode(nextMode)
      return
    }
    const next = !isComposerOpen
    commitLocalAccountPreferences({
      ...latestAccountPreferencesRef.current,
      inputMode: next ? 'text' : 'voice',
    })
    composerFocusRequestedRef.current = next
    persistedInputModeRef.current = next ? 'text' : 'voice'
    try {
      localStorage.setItem(LS_KEY_INPUT_MODE, next ? 'text' : 'voice')
    } catch {
      // Ignore local persistence failures and keep in-memory state.
    }
    if (isComposerOpen) {
      composerTextareaRef.current?.blur()
    }
    setIsComposerOpen(next)
  }, [commitLocalAccountPreferences, hashRushGameChatMode, hashRushGameChatShown, isComposerOpen])

  // The game's 💬: the room's composer comes up over the game, in the input
  // mode the viewer keeps for the room (keyboard or Start) unless one is asked.
  const openHashRushGameChat = useCallback((mode?: 'text' | 'voice') => {
    const nextMode = mode ?? (isComposerOpen ? 'text' : 'voice')
    composerFocusRequestedRef.current = nextMode === 'text'
    setHashRushGameChatMode(nextMode)
    // Already drawn under the game: focus it now, inside the tap (iOS only
    // raises the keyboard from a touch).
    if (nextMode === 'text' && composerTextareaRef.current) focusComposerTextarea()
  }, [focusComposerTextarea, isComposerOpen])

  const closeHashRushGameChat = useCallback(() => {
    composerFocusRequestedRef.current = false
    composerTextareaRef.current?.blur()
    setHashRushGameChatMode(null)
  }, [])

  const handleComposerDraftChange = useCallback((event: ChangeEvent<HTMLTextAreaElement>) => {
    const nextDraft = event.currentTarget.value
    composerDraftRef.current = nextDraft
    persistComposerDraft(nextDraft, composerDraftStorageKey)
    const nextHasDraft = nextDraft.trim().length > 0
    setComposerHasDraft((current) => current === nextHasDraft ? current : nextHasDraft)
    syncComposerTextareaHeight(event.currentTarget)
  }, [composerDraftStorageKey, syncComposerTextareaHeight])

  // System share sheet: suggest this room there (it lists the rooms the app
  // reported as direct targets). Reported each time the room is opened, so iOS ranks the
  // rooms the user actually uses first.
  const shareTargetDonationKeyRef = useRef('')
  useEffect(() => {
    if (!isVisible || !conversationId || !viewerUserId || typeof window === 'undefined') return
    const donation = buildNativeShareTargetDonation({
      conversationId,
      title: shownConversationTitle,
      otherMembers: initialOtherMembers ?? [],
      origin: window.location.origin,
    })
    if (!donation) return
    const donationKey = JSON.stringify(donation)
    if (shareTargetDonationKeyRef.current === donationKey) return
    shareTargetDonationKeyRef.current = donationKey
    postNativeShareTargetDonate(donation)
  }, [conversationId, initialOtherMembers, isVisible, shownConversationTitle, viewerUserId])
  useEffect(() => {
    if (!isVisible) shareTargetDonationKeyRef.current = ''
  }, [isVisible])

  // Text or a link shared to HashChat from another app lands in the message
  // box (after any draft already there) for the user to review and send.
  const pendingNativeShareVersion = useSyncExternalStore(subscribePendingNativeShare, getPendingNativeShareVersion, () => '')
  const sharedTextComposerOpenUntilRef = useRef(0)
  const [sharedTextArrivalCount, setSharedTextArrivalCount] = useState(0)
  useEffect(() => {
    if (!pendingNativeShareVersion || !isVisible || !conversationId || !viewerUserId) return
    const sharedText = takePendingNativeShareText(conversationId)
    if (!sharedText) return
    const currentDraft = composerTextareaRef.current?.value ?? composerDraftRef.current
    const nextDraft = currentDraft.trim() ? `${currentDraft.replace(/\s+$/, '')}\n${sharedText}` : sharedText
    composerDraftRef.current = nextDraft
    persistComposerDraft(nextDraft, composerDraftStorageKey)
    setComposerHasDraft(true)
    if (composerTextareaRef.current) {
      composerTextareaRef.current.value = nextDraft
      syncComposerTextareaHeight(composerTextareaRef.current)
    }
    sharedTextComposerOpenUntilRef.current = Date.now() + 8_000
    setSharedTextArrivalCount((count) => count + 1)
  }, [composerDraftStorageKey, conversationId, isVisible, pendingNativeShareVersion, syncComposerTextareaHeight, viewerUserId])
  // Voice mode has no message box on screen: show the keyboard-mode box, which
  // mounts with this draft. A room that is still loading applies its saved
  // input mode a moment later, so the box is reopened for a short while.
  useEffect(() => {
    if (isComposerOpen || Date.now() > sharedTextComposerOpenUntilRef.current) return
    setIsComposerOpen(true)
  }, [isComposerOpen, sharedTextArrivalCount])

  const handleComposerSubmit = useCallback((event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const textarea = composerTextareaRef.current
    const nextText = (textarea?.value ?? composerDraftRef.current).trim()
    if (!nextText) {
      focusComposerTextarea()
      return
    }

    const submittedUtteranceId = submitExternalUtterance({
      text: nextText,
      sourceLanguage: 'unknown',
      speaker: composerCopy.manualSpeakerLabel,
      replyTo: replyTarget,
    })
    if (!submittedUtteranceId) return
    setReplyTarget(null)
    composerDraftRef.current = ''
    if (textarea) {
      textarea.value = ''
    }
    setComposerHasDraft(false)
    persistComposerDraft('', composerDraftStorageKey)
    // Keep the same textarea focused so submitting does not dismiss the
    // mobile keyboard or require the user to tap the field again.
    focusComposerTextarea()
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        syncComposerTextareaHeight(composerTextareaRef.current)
      })
    } else {
      syncComposerTextareaHeight(composerTextareaRef.current)
    }
  }, [composerCopy.manualSpeakerLabel, composerDraftStorageKey, focusComposerTextarea, replyTarget, submitExternalUtterance, syncComposerTextareaHeight])

  // A quick chat line under Hash Rush goes the same way as typed text: a
  // normal room message (history, translation, push and coins as always). The
  // draft and a reply being written stay as they are.
  const handleHashRushQuickChat = useCallback((text: string) => {
    submitExternalUtterance({
      text,
      sourceLanguage: 'unknown',
      speaker: composerCopy.manualSpeakerLabel,
    })
  }, [composerCopy.manualSpeakerLabel, submitExternalUtterance])

  // Quick chat sits right above the composer while Hash Rush is up, in rooms
  // the viewer can still write to.
  const hashRushQuickChatVisible = hashRushGameChatShown && Boolean(conversationId) && !isBlockedCounterpart

  const handleComposerTextareaFocus = useCallback(() => {
    setIsComposerTextareaFocused(true)
    // Typing again: the keyboard takes the "+" panel's place.
    if (actionPanelOpenForRef.current) holdActionPanelRoomForKeyboard()
    setActionPanelOpenFor(null)
  }, [holdActionPanelRoomForKeyboard])
  const handleComposerTextareaBlur = useCallback(() => setIsComposerTextareaFocused(false), [])

  useEffect(() => {
    setReplyTarget(null)
  }, [conversationId])

  const handleReplyToMessage = useCallback((reference: MessageReplyReference) => {
    setReplyTarget(reference)
    // From the talk read back over the game: the game's composer, with the keyboard.
    if (hashRushGameOpen && hashRushGameChatMode !== 'text') openHashRushGameChat('text')
    else if (composerShown) focusComposerTextarea()
    else handleToggleComposer()
  }, [composerShown, focusComposerTextarea, handleToggleComposer, hashRushGameChatMode, hashRushGameOpen, openHashRushGameChat])

  const handleCancelReply = useCallback(() => setReplyTarget(null), [])

  // Only messages already in the loaded history can be jumped to.
  const handleJumpToMessage = useCallback((id: string) => {
    const row = chatRef.current?.querySelector<HTMLElement>(`[data-utterance-id="${CSS.escape(id)}"]`)
    if (!row) return
    row.scrollIntoView({ block: 'center', behavior: 'smooth' })
    row.animate?.(
      [{ backgroundColor: 'rgba(251, 191, 36, 0.28)' }, { backgroundColor: 'rgba(251, 191, 36, 0)' }],
      { duration: 1400, easing: 'ease-out' },
    )
  }, [])

  // A search result: the menu closes and the room goes to the message, reading
  // older pages until it is there (100 messages each, so up to 5,000 back).
  const olderPagesRef = useRef({ load: loadOlderUtterances, more: hasOlderUtterances })
  useEffect(() => { olderPagesRef.current = { load: loadOlderUtterances, more: hasOlderUtterances } }, [hasOlderUtterances, loadOlderUtterances])
  const goToMessage = useCallback((messageId: string) => {
    const isThere = () => !!chatRef.current?.querySelector(`[data-utterance-id="${CSS.escape(messageId)}"]`)
    void (async () => {
      const started = Date.now()
      let toastId: string | number | null = null
      for (let page = 0; page < 50 && chatRef.current && !isThere() && olderPagesRef.current.more; page += 1) {
        if (toastId === null) toastId = toast.loading(messageSearchCopy(uiLocale).title)
        suppressAutoScrollRef.current = true
        await olderPagesRef.current.load()
        // The page is drawn before the message is looked for in it.
        await new Promise((resolve) => window.setTimeout(resolve, 60))
      }
      // The menu has slid away by then: the row is seen lighting up.
      await new Promise((resolve) => window.setTimeout(resolve, Math.max(0, 380 - (Date.now() - started))))
      if (toastId !== null) toast.dismiss(toastId)
      if (isThere()) {
        // A room that has just opened still follows its newest message.
        userDetachedFromBottomRef.current = true
        suppressAutoScrollRef.current = true
        shouldAutoScroll.current = false
        handleJumpToMessage(messageId)
      } else if (chatRef.current) toast.error(messageSearchCopy(uiLocale).tooFar)
    })()
  }, [handleJumpToMessage, uiLocale])
  const handleMessageSearchPick = useCallback((hit: MessageSearchHit) => {
    requestCloseMenuPanel()
    goToMessage(hit.id)
  }, [goToMessage, requestCloseMenuPanel])
  // A message found from the chat list: this room was opened for it.
  useEffect(() => {
    let timer = 0
    const look = () => {
      window.clearTimeout(timer)
      const messageId = peekMessageJump(conversationId)
      if (!messageId) return
      if (chatRef.current?.querySelector('[data-utterance-id]')) {
        clearMessageJump()
        goToMessage(messageId)
        return
      }
      timer = window.setTimeout(look, 120)
    }
    look()
    window.addEventListener(MESSAGE_JUMP_EVENT, look)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener(MESSAGE_JUMP_EVENT, look)
    }
  }, [conversationId, goToMessage])

  const recalledUtteranceIds = useMemo(
    () => new Set(utterances.filter((utterance) => utterance.recalled).map((utterance) => utterance.id)),
    [utterances],
  )
  const replyRoomContext = useMemo(() => ({
    locale: uiLocale,
    viewerUserId,
    displayLanguages: [...normalizedPreferredDisplayLanguages, preferredDisplayLanguage, resolvedDefaultDisplayLanguage],
    recalledIds: recalledUtteranceIds,
    onReply: handleReplyToMessage,
    onJumpTo: handleJumpToMessage,
  }), [handleJumpToMessage, handleReplyToMessage, normalizedPreferredDisplayLanguages, preferredDisplayLanguage,
    recalledUtteranceIds, resolvedDefaultDisplayLanguage, uiLocale, viewerUserId])

  useImperativeHandle(ref, () => ({
    startRecording: async () => {
      if (speechLengthIntro && !speechLengthDefaultAppliedRef.current) {
        setIntroStartQueued(true)
        return
      }
      await handleStartRecording()
    },
    stopRecording: async (options) => {
      if (options?.discardPendingFinalization) {
        prepareForDeletion()
      }
      await handleStopRecording(options)
    },
    prepareForDeletion,
    isSttSessionRunning: () => isSttSessionRunning,
    requestCloseTopmostOverlay,
    resetNavigationOverlays,
  }), [handleStartRecording, handleStopRecording, isSttSessionRunning, prepareForDeletion, requestCloseTopmostOverlay, resetNavigationOverlays, speechLengthIntro])

  const chatRef = useRef<HTMLDivElement>(null)
  const scrollDateLabelAnchorsRef = useRef<ScrollDateLabelAnchor[]>([])
  const viewportAnchorSnapshotRef = useRef<ScrollViewportAnchorSnapshot | null>(null)
  const lateMessageHeightChangeEffectAboveViewportAnchorRef = useRef<LateMessageHeightChangeEffectAboveViewportAnchor>({
    anchorUtteranceId: null,
    deltaAboveAnchorPx: 0,
    changedMessages: [],
  })
  const lastDistanceToBottomRef = useRef(0)
  const renderedMessageCountsRef = useRef<ChatScrollMessageCountSnapshot>({
    utteranceCount: utterances.length,
    liveUtteranceCount: liveUtterances.length,
  })
  const shouldAutoScroll = useRef(true)
  const suppressAutoScrollRef = useRef(false)
  const userScrollIntentUntilRef = useRef(0)
  const lastChatScrollTopRef = useRef(0)
  // scrollTop + clientHeight as the view last stood: what a change of the box's height keeps in place.
  const lastChatBottomEdgeRef = useRef(0)
  // The height the chat box had when its resize was last handled (null: not seen yet).
  const chatBoxClientHeightRef = useRef<number | null>(null)
  const userDetachedFromBottomRef = useRef(false)
  // The view is on its way to the latest message until then (Date.now()).
  const jumpToLatestUntilRef = useRef(0)
  const hasInitialBottomAnchorRef = useRef(false)
  const bottomAnchorConversationRef = useRef(conversationId)
  const allowAutoTopPaginationRef = useRef(false)
  const isPaginatingRef = useRef(false)
  const prevScrollHeightRef = useRef<number | null>(null)
  const prevScrollTopRef = useRef<number | null>(null)
  const isLoadingOlderRef = useRef(false)
  const [unreadDividerUtteranceId, setUnreadDividerUtteranceId] = useState<string | null>(null)
  const autoScrollSchedulerRef = useRef(createAutoScrollScheduler())
  const scrollUiHideTimerRef = useRef<number | null>(null)
  const scrollStateFrameRef = useRef<{
    frameId: number | null
    fromUserScroll: boolean
  }>({
    frameId: null,
    fromUserScroll: false,
  })
  const scrollUiVisibleRef = useRef(false)
  const scrollDateLabelRef = useRef('')
  const previousDisplayUtteranceIdsRef = useRef<string[] | null>(null)
  const scrollMetricsRef = useRef<LivePhoneDemoScrollMetrics>(INITIAL_SCROLL_METRICS)
  const scrollHandlerMeasurementRef = useRef<LivePhoneDemoScrollHandlerMeasurementState | null>(null)
  const scrollHandlerMeasurementLoggedSampleCountRef = useRef(0)
  const [scrollUiVisible, setScrollUiVisible] = useState(false)
  const [scrollDateLabel, setScrollDateLabel] = useState('')
  const [scrollMetrics, setScrollMetrics] = useState<LivePhoneDemoScrollMetrics>(INITIAL_SCROLL_METRICS)

  const configureScrollHandlerMeasurement = useCallback(() => {
    if (process.env.NODE_ENV === 'production' || typeof window === 'undefined') {
      scrollHandlerMeasurementRef.current = null
      return
    }

    const activeCounter = resolveLivePhoneDemoScrollMeasurementCounter({
      nodeEnv: process.env.NODE_ENV,
      search: window.location.search || '',
      storageValue: readLiveDemoScrollMeasurementStorageValue(),
    })

    scrollHandlerMeasurementLoggedSampleCountRef.current = 0
    scrollHandlerMeasurementRef.current = activeCounter === LIVE_DEMO_SCROLL_HANDLER_MEASUREMENT_COUNTER
      ? {
          counter: LIVE_DEMO_SCROLL_HANDLER_MEASUREMENT_COUNTER,
          samplesMs: [],
          latestMs: 0,
          maxMs: 0,
        }
      : null
  }, [])

  const recordScrollHandlerMeasurement = useCallback((durationMs: number) => {
    if (process.env.NODE_ENV === 'production') return

    const measurementState = scrollHandlerMeasurementRef.current
    if (!measurementState) return

    const snapshot = recordLivePhoneDemoScrollHandlerMeasurement(measurementState, durationMs)
    if (
      !snapshot.representative
      || snapshot.sampleCount % LIVE_DEMO_SCROLL_HANDLER_MEASUREMENT_SAMPLE_TARGET !== 0
      || scrollHandlerMeasurementLoggedSampleCountRef.current === snapshot.sampleCount
    ) {
      return
    }

    scrollHandlerMeasurementLoggedSampleCountRef.current = snapshot.sampleCount
    console.info('[MingleLiveDemoScroll]', snapshot)
  }, [])

  useEffect(() => {
    configureScrollHandlerMeasurement()
  }, [configureScrollHandlerMeasurement])

  const captureCurrentViewportAnchorSnapshot = useCallback((scrollTop: number) => {
    viewportAnchorSnapshotRef.current = resolveScrollViewportAnchorSnapshot({
      anchors: scrollDateLabelAnchorsRef.current,
      scrollTop,
    })
  }, [])

  const handleLoadOlder = useCallback(() => {
    const node = chatRef.current
    if (isLoadingOlderRef.current || !hasOlderUtterances || !node) return
    isLoadingOlderRef.current = true
    suppressAutoScrollRef.current = true
    shouldAutoScroll.current = false
    isPaginatingRef.current = true
    captureCurrentViewportAnchorSnapshot(node.scrollTop)
    prevScrollHeightRef.current = node.scrollHeight
    prevScrollTopRef.current = node.scrollTop
    void loadOlderUtterances().then((didLoad) => {
      if (didLoad) {
        // The prepend layout effect releases the loading state; if the load left the list
        // unchanged it never runs, so release it here instead of leaving the spinner up.
        window.setTimeout(() => {
          if (!isPaginatingRef.current || prevScrollHeightRef.current === null) return
          prevScrollHeightRef.current = null
          prevScrollTopRef.current = null
          isPaginatingRef.current = false
          isLoadingOlderRef.current = false
        }, OLDER_LOAD_RELEASE_FALLBACK_MS)
        return
      }
      prevScrollHeightRef.current = null
      prevScrollTopRef.current = null
      isPaginatingRef.current = false
      isLoadingOlderRef.current = false
    }).catch(() => {
      prevScrollHeightRef.current = null
      prevScrollTopRef.current = null
      isPaginatingRef.current = false
      isLoadingOlderRef.current = false
    })
  }, [captureCurrentViewportAnchorSnapshot, hasOlderUtterances, loadOlderUtterances])

  const markUserScrollIntent = useCallback(() => {
    userScrollIntentUntilRef.current = Date.now() + USER_SCROLL_INTENT_WINDOW_MS
  }, [])

  // Re-applying the position saved before an OS kill is the user's own scroll
  // position coming back: it must stop auto-follow just like a manual scroll.
  useEffect(() => {
    const node = chatRef.current
    if (!node) return
    node.addEventListener(RESTORE_SCROLL_EVENT, markUserScrollIntent)
    return () => {
      node.removeEventListener(RESTORE_SCROLL_EVENT, markUserScrollIntent)
    }
  }, [markUserScrollIntent])

  const isUserScrollIntentActive = useCallback(() => {
    return Date.now() <= userScrollIntentUntilRef.current
  }, [])

  const clearScrollUiHideTimer = useCallback(() => {
    if (scrollUiHideTimerRef.current) {
      window.clearTimeout(scrollUiHideTimerRef.current)
      scrollUiHideTimerRef.current = null
    }
  }, [])

  const clearPendingAutoScrollTimer = useCallback(() => {
    autoScrollSchedulerRef.current.cancel()
  }, [])

  const refreshScrollDateLabelAnchors = useCallback(() => {
    const node = chatRef.current
    if (!node) {
      scrollDateLabelAnchorsRef.current = []
      lateMessageHeightChangeEffectAboveViewportAnchorRef.current = {
        anchorUtteranceId: null,
        deltaAboveAnchorPx: 0,
        changedMessages: [],
      }
      return
    }

    const previousAnchors = scrollDateLabelAnchorsRef.current
    const nextAnchors = readScrollDateLabelAnchors(node)
    const lateMessageHeightChangeEffect = deriveLateMessageHeightChangeEffectAboveViewportAnchor({
      previousAnchors,
      nextAnchors,
      viewportAnchor: viewportAnchorSnapshotRef.current,
    })
    lateMessageHeightChangeEffectAboveViewportAnchorRef.current = lateMessageHeightChangeEffect
    const maxScrollTop = node.scrollHeight - node.clientHeight
    const anchorScrollTop = resolveLateMessageHeightChangeAnchorScrollTop({
      viewportAnchor: viewportAnchorSnapshotRef.current,
      nextAnchors,
      currentScrollTop: node.scrollTop,
      deltaAboveAnchorPx: lateMessageHeightChangeEffect.deltaAboveAnchorPx,
      maxScrollTop,
    })
    // A reader of the history keeps their row; a view that follows the latest
    // message stays at the end (the distance is the one from before the rows changed).
    const adjustedScrollTop = resolveRowReflowScrollTop({
      isFollowingLatest: hasInitialBottomAnchorRef.current
        && !userDetachedFromBottomRef.current
        && !isPaginatingRef.current
        && lastDistanceToBottomRef.current <= AUTO_SCROLL_BOTTOM_THRESHOLD_PX,
      rowsReflowed: didExistingRowsReflow(previousAnchors, nextAnchors),
      anchorScrollTop,
      currentScrollTop: node.scrollTop,
      maxScrollTop,
    })
    if (adjustedScrollTop !== null) {
      node.scrollTop = adjustedScrollTop
    }
    scrollDateLabelAnchorsRef.current = nextAnchors
  }, [])

  const applyScrollMetricsState = useCallback((nextMetrics: LivePhoneDemoScrollMetrics) => {
    if (areScrollMetricsEqual(scrollMetricsRef.current, nextMetrics)) return
    scrollMetricsRef.current = nextMetrics
    setScrollMetrics(nextMetrics)
  }, [])

  const applyScrollDateLabelState = useCallback((nextDateLabel: string) => {
    if (!shouldUpdateScrollDateLabelState(scrollDateLabelRef.current, nextDateLabel)) return
    scrollDateLabelRef.current = nextDateLabel
    setScrollDateLabel(nextDateLabel)
  }, [])

  const applyScrollUiVisibleState = useCallback((nextVisible: boolean) => {
    if (scrollUiVisibleRef.current === nextVisible) return
    scrollUiVisibleRef.current = nextVisible
    setScrollUiVisible(nextVisible)
  }, [])

  const updateScrollDerivedState = useCallback((options?: { fromUserScroll?: boolean }) => {
    if (!chatRef.current) return
    const fromUserScroll = options?.fromUserScroll === true
    const { scrollTop, scrollHeight, clientHeight } = chatRef.current
    captureCurrentViewportAnchorSnapshot(scrollTop)
    if (shouldCapturePrependScrollTopSnapshot({
      isPaginating: isPaginatingRef.current,
      previousScrollHeight: prevScrollHeightRef.current,
      currentScrollHeight: scrollHeight,
    })) {
      prevScrollTopRef.current = scrollTop
    }
    const distanceToBottom = Math.max(0, scrollHeight - scrollTop - clientHeight)
    lastDistanceToBottomRef.current = distanceToBottom
    const nextScrollState = deriveScrollAutoFollowState({
      distanceToBottom,
      fromUserScroll,
      suppressAutoScroll: suppressAutoScrollRef.current,
      isPaginating: isPaginatingRef.current,
      isLoadingOlder: isLoadingOlderRef.current,
      nearBottomThresholdPx: AUTO_SCROLL_BOTTOM_THRESHOLD_PX,
    })
    if (distanceToBottom <= USER_DETACH_REATTACH_DISTANCE_PX) userDetachedFromBottomRef.current = false
    const isUserDetached = userDetachedFromBottomRef.current
    suppressAutoScrollRef.current = isUserDetached || nextScrollState.suppressAutoScroll
    shouldAutoScroll.current = !isUserDetached && nextScrollState.shouldAutoScroll

    const nextScrollMetrics = deriveLivePhoneDemoScrollMetrics({
      scrollTop,
      scrollHeight,
      clientHeight,
    })
    applyScrollMetricsState(nextScrollMetrics)

    applyScrollDateLabelState(findTopVisibleUtteranceDateLabel(
      scrollDateLabelAnchorsRef.current,
      scrollTop,
      uiLocale,
    ))

    if (
      allowAutoTopPaginationRef.current
      && scrollTop < 100
      && hasOlderUtterances
      && !isLoadingOlderRef.current
    ) {
      handleLoadOlder()
    }
  }, [
    applyScrollDateLabelState,
    applyScrollMetricsState,
    captureCurrentViewportAnchorSnapshot,
    hasOlderUtterances,
    handleLoadOlder,
    uiLocale,
  ])

  const processScrollEventDerivedState = useCallback((options: { fromUserScroll: boolean }) => {
    const { fromUserScroll } = options
    updateScrollDerivedState({ fromUserScroll })

    if (fromUserScroll && (!shouldAutoScroll.current || suppressAutoScrollRef.current)) {
      clearPendingAutoScrollTimer()
    }

    const scrollUi = deriveScrollUiVisibility({
      fromUserScroll,
      shouldAutoScroll: shouldAutoScroll.current,
    })

    if (!scrollUi.visible) {
      clearScrollUiHideTimer()
      applyScrollUiVisibleState(false)
      return
    }

    applyScrollUiVisibleState(true)
    clearScrollUiHideTimer()
    if (scrollUi.scheduleHideTimer) {
      scrollUiHideTimerRef.current = window.setTimeout(() => {
        applyScrollUiVisibleState(false)
      }, SCROLL_UI_HIDE_DELAY_MS)
    }
  }, [
    applyScrollUiVisibleState,
    clearPendingAutoScrollTimer,
    clearScrollUiHideTimer,
    updateScrollDerivedState,
  ])

  const cancelScheduledScrollEventDerivedState = useCallback(() => {
    if (scrollStateFrameRef.current.frameId !== null) {
      window.cancelAnimationFrame(scrollStateFrameRef.current.frameId)
      scrollStateFrameRef.current.frameId = null
    }
    scrollStateFrameRef.current.fromUserScroll = false
  }, [])

  const scheduleScrollEventDerivedState = useCallback((options: { fromUserScroll: boolean }) => {
    scrollStateFrameRef.current.fromUserScroll = (
      scrollStateFrameRef.current.fromUserScroll
      || options.fromUserScroll
    )

    if (scrollStateFrameRef.current.frameId !== null) return

    scrollStateFrameRef.current.frameId = window.requestAnimationFrame(() => {
      const fromUserScroll = scrollStateFrameRef.current.fromUserScroll
      scrollStateFrameRef.current.frameId = null
      scrollStateFrameRef.current.fromUserScroll = false
      processScrollEventDerivedState({ fromUserScroll })
    })
  }, [processScrollEventDerivedState])

  const handleScroll = useCallback(() => {
    const measurementStartMs = scrollHandlerMeasurementRef.current ? readBrowserPerformanceNowMs() : null
    const node = chatRef.current
    if (node) {
      const scrollTop = node.scrollTop
      captureCurrentViewportAnchorSnapshot(scrollTop)
      const previousScrollHeight = prevScrollHeightRef.current

      if (
        shouldReadPrependScrollHeightForSnapshot({
          isPaginating: isPaginatingRef.current,
          previousScrollHeight,
        })
        && shouldCapturePrependScrollTopSnapshot({
          isPaginating: true,
          previousScrollHeight,
          currentScrollHeight: node.scrollHeight,
        })
      ) {
        prevScrollTopRef.current = scrollTop
      }
    }
    if (node) {
      // The user's own move up wins at once and stays in force: the derived
      // state below is only computed a frame later, and it must not turn
      // following back on just because the view is still near the bottom.
      userDetachedFromBottomRef.current = resolveUserDetachedFromBottom({
        wasDetached: userDetachedFromBottomRef.current,
        fromUserScroll: isUserScrollIntentActive(),
        previousScrollTop: lastChatScrollTopRef.current,
        scrollTop: node.scrollTop,
        distanceToBottom: node.scrollHeight - node.scrollTop - node.clientHeight,
      })
      if (userDetachedFromBottomRef.current) {
        suppressAutoScrollRef.current = true
        shouldAutoScroll.current = false
      }
      lastChatScrollTopRef.current = node.scrollTop
      // Only while the box still has the height its last resize was handled for. A
      // scroll seen between a change of height and that handling (the browser's own
      // clamp, or an older scroll arriving late) pairs the new height with an offset
      // the resize has not placed yet: Galaxy S9 lost 52pt of the latest messages
      // on some keyboard-to-panel changes.
      if (node.clientHeight === chatBoxClientHeightRef.current) {
        lastChatBottomEdgeRef.current = node.scrollTop + node.clientHeight
      }
    }
    scheduleScrollEventDerivedState({ fromUserScroll: isUserScrollIntentActive() })
    if (measurementStartMs !== null) {
      recordScrollHandlerMeasurement(readBrowserPerformanceNowMs() - measurementStartMs)
    }
  }, [
    captureCurrentViewportAnchorSnapshot,
    isUserScrollIntentActive,
    recordScrollHandlerMeasurement,
    scheduleScrollEventDerivedState,
  ])

  const handleScrollToBottom = useCallback(() => {
    if (!chatRef.current) return
    markUserScrollIntent()
    clearPendingAutoScrollTimer()
    userDetachedFromBottomRef.current = false
    suppressAutoScrollRef.current = false
    shouldAutoScroll.current = true
    jumpToLatestUntilRef.current = Date.now() + JUMP_TO_LATEST_MS
    chatRef.current.scrollTo({ top: chatRef.current.scrollHeight, behavior: 'smooth' })
    autoScrollSchedulerRef.current.markPerformed()
    updateScrollDerivedState({ fromUserScroll: true })
  }, [clearPendingAutoScrollTimer, markUserScrollIntent, updateScrollDerivedState])

  const handleNativeAppUpdatePress = useCallback(() => {
    if (!nativeAppUpdate?.updateUrl?.trim()) return

    closeMenuPanel()
    openNativeAppUpdateStore(nativeAppUpdate.updateUrl)
  }, [closeMenuPanel, nativeAppUpdate?.updateUrl])

  useEffect(() => {
    if (typeof window === 'undefined') return

    const cachedBannerLayout = readCachedNativeUiBannerLayout(window)
    if (cachedBannerLayout) {
      setNativeBannerLayout(cachedBannerLayout)
    }

    const handleNativeUiEvent = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail
      const bannerLayout = parseNativeUiBannerLayoutDetail(detail)
      if (!bannerLayout) return
      setNativeBannerLayout(bannerLayout)
    }

    window.addEventListener(NATIVE_UI_EVENT, handleNativeUiEvent as EventListener)
    return () => {
      window.removeEventListener(NATIVE_UI_EVENT, handleNativeUiEvent as EventListener)
    }
  }, [])

  const nativeAppUpdateCardContent = useMemo(
    () => resolveNativeAppUpdateCardContent(nativeAppUpdate, nativeAppUpdateCopy),
    [nativeAppUpdate, nativeAppUpdateCopy],
  )

  // Follows a bubble that grew a line. Declared before the layout effects
  // below on purpose: they re-read the distance to the bottom, and a bubble
  // that grew past the near-bottom band in one update would otherwise read as
  // "the user scrolled away" before this had the chance to follow it.
  const liveGrowthRollFrameRef = useRef<number | null>(null)
  const cancelLiveGrowthRoll = useCallback(() => {
    if (liveGrowthRollFrameRef.current === null) return
    window.cancelAnimationFrame(liveGrowthRollFrameRef.current)
    liveGrowthRollFrameRef.current = null
  }, [])
  useEffect(() => cancelLiveGrowthRoll, [cancelLiveGrowthRoll])
  useLayoutEffect(() => {
    if (LIVE_GROWTH_FOLLOW_MODE === 'throttled') return
    const node = chatRef.current
    const isFollowing = () => (
      hasInitialBottomAnchorRef.current
      && shouldAutoScroll.current
      && !suppressAutoScrollRef.current
      && !userDetachedFromBottomRef.current
      && !isPaginatingRef.current
      && !isLoadingOlderRef.current
    )
    if (!node || !isFollowing()) return
    if (node.scrollHeight - node.clientHeight - node.scrollTop <= 1) return

    if (LIVE_GROWTH_FOLLOW_MODE === 'instant') {
      node.scrollTop = node.scrollHeight - node.clientHeight
      return
    }

    // A line added mid-roll restarts the roll from where the view is now.
    cancelLiveGrowthRoll()
    const startScrollTop = node.scrollTop
    const startedAtMs = performance.now()
    const step = (nowMs: number) => {
      liveGrowthRollFrameRef.current = null
      if (!isFollowing()) return
      const targetScrollTop = node.scrollHeight - node.clientHeight
      node.scrollTop = resolveLiveGrowthRollScrollTop({
        startScrollTop,
        targetScrollTop,
        elapsedMs: nowMs - startedAtMs,
      })
      if (targetScrollTop - node.scrollTop > 1) {
        liveGrowthRollFrameRef.current = window.requestAnimationFrame(step)
      }
    }
    liveGrowthRollFrameRef.current = window.requestAnimationFrame(step)
  }, [cancelLiveGrowthRoll, demoTypingText, isConnecting, liveUtterances, utterances])

  useLayoutEffect(() => {
    const nextCounts: ChatScrollMessageCountSnapshot = {
      utteranceCount: utterances.length,
      liveUtteranceCount: liveUtterances.length,
    }
    const autoScrollState = deriveNewMessageAutoScrollState({
      previousCounts: renderedMessageCountsRef.current,
      nextCounts,
      previousDistanceToBottom: lastDistanceToBottomRef.current,
      isPaginating: isPaginatingRef.current,
      isLoadingOlder: isLoadingOlderRef.current,
      nearBottomThresholdPx: AUTO_SCROLL_BOTTOM_THRESHOLD_PX,
    })

    renderedMessageCountsRef.current = nextCounts

    if (
      !autoScrollState.shouldAutoScroll
      || userDetachedFromBottomRef.current
      || !hasInitialBottomAnchorRef.current
      || !chatRef.current
    ) return

    const node = chatRef.current
    suppressAutoScrollRef.current = false
    shouldAutoScroll.current = true

    const autoScrollTargetTop = resolveNewMessageAutoScrollTargetTop({
      shouldAutoScroll: autoScrollState.shouldAutoScroll,
      currentScrollTop: node.scrollTop,
      currentScrollHeight: node.scrollHeight,
      currentClientHeight: node.clientHeight,
    })

    if (autoScrollTargetTop !== null) {
      node.scrollTop = autoScrollTargetTop
      autoScrollSchedulerRef.current.markPerformed()
    }

    updateScrollDerivedState()
  }, [
    liveUtterances.length,
    updateScrollDerivedState,
    utterances.length,
  ])

  // The chat box gets shorter or taller with no scroll when the keyboard, the
  // + panel or a banner comes and goes. What was at its bottom edge stays
  // there, and the jump-to-latest button is worked out again.
  // The chat box is not there while a room's stored transcript is being read
  // (the spinner is drawn instead), so it is looked for again once that is done.
  const isChatBoxMounted = headerMode !== 'conversation' || isStorageHydrated
  useEffect(() => {
    const node = chatRef.current
    chatBoxClientHeightRef.current = null
    if (!isChatBoxMounted || !node || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      const clientHeight = node.clientHeight
      // Hidden (the room is off screen): nothing to keep, and no height to compare with later.
      if (clientHeight <= 0) return
      const previousClientHeight = chatBoxClientHeightRef.current
      chatBoxClientHeightRef.current = clientHeight
      if (previousClientHeight === null) {
        lastChatBottomEdgeRef.current = node.scrollTop + clientHeight
        return
      }
      if (previousClientHeight === clientHeight) return
      if (hasInitialBottomAnchorRef.current && !isPaginatingRef.current) {
        const target = resolveChatBoxResizeScrollTop({
          previousBottomEdge: lastChatBottomEdgeRef.current,
          clientHeight,
          scrollTop: node.scrollTop,
          scrollHeight: node.scrollHeight,
          jumpingToLatest: Date.now() < jumpToLatestUntilRef.current,
        })
        if (target !== null) {
          node.scrollTop = target
          lastChatScrollTopRef.current = target
        }
      }
      lastChatBottomEdgeRef.current = node.scrollTop + clientHeight
      updateScrollDerivedState()
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [isChatBoxMounted, updateScrollDerivedState])

  // Rows are measured again whenever they may have changed height: the text
  // size, the bubble layout (each row takes it in the same render), new rows.
  useLayoutEffect(() => {
    refreshScrollDateLabelAnchors()
    updateScrollDerivedState()
  }, [
    bubbleDisplayMode,
    chatBubbleTextClassName,
    demoTypingText,
    liveUtterances.length,
    refreshScrollDateLabelAnchors,
    updateScrollDerivedState,
    utterances,
  ])

  useEffect(() => {
    if (typeof MutationObserver === 'undefined' || !chatRef.current) return

    const node = chatRef.current
    let rafId: number | null = null
    const scheduleRefresh = () => {
      captureCurrentViewportAnchorSnapshot(node.scrollTop)
      if (rafId !== null) return
      rafId = window.requestAnimationFrame(() => {
        rafId = null
        refreshScrollDateLabelAnchors()
        updateScrollDerivedState()
      })
    }
    const observer = new MutationObserver(scheduleRefresh)

    observer.observe(node, {
      childList: true,
      subtree: true,
      characterData: true,
    })

    return () => {
      observer.disconnect()
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
      }
    }
  }, [captureCurrentViewportAnchorSnapshot, refreshScrollDateLabelAnchors, updateScrollDerivedState])

  // Anchor once per entry, after the cached transcript has mounted. Later
  // messages use the existing near-bottom policy, never an entry-time timer.
  useLayoutEffect(() => {
    if (bottomAnchorConversationRef.current !== conversationId) {
      bottomAnchorConversationRef.current = conversationId
      hasInitialBottomAnchorRef.current = false
      allowAutoTopPaginationRef.current = false
      setUnreadDividerUtteranceId(null)
    }
    if (!isVisible) {
      hasInitialBottomAnchorRef.current = false
      allowAutoTopPaginationRef.current = false
      setUnreadDividerUtteranceId(null)
      return
    }
    const node = chatRef.current
    const hasUnread = initialUnreadMessageCount > 0 && Boolean(viewerUserId)
    if (!node || !shouldAnchorConversationEntry({
      isVisible, isStorageHydrated, hasAnchored: hasInitialBottomAnchorRef.current,
      messageCount: utterances.length, isServerPending: isInitialServerHydrationPending,
      hasUnread,
    })) return
    const firstUnreadId = hasUnread
      ? resolveFirstUnreadUtteranceId({ utterances, unreadCount: initialUnreadMessageCount, viewerUserId })
      : null
    const firstUnreadRow = firstUnreadId
      ? node.querySelector<HTMLElement>(`[data-utterance-id="${CSS.escape(firstUnreadId)}"]`)
      : null
    // The line stays where the unread messages began for this visit only; the next entry
    // draws it again only if something is unread then.
    setUnreadDividerUtteranceId(firstUnreadRow ? firstUnreadId : null)
    if (firstUnreadRow) {
      // Instant jump (no smooth scroll): first unread row at the top of the
      // viewport. updateScrollDerivedState below decides auto-follow from the
      // resulting distance, so new messages don't yank the viewer down.
      node.scrollTop += firstUnreadRow.getBoundingClientRect().top - node.getBoundingClientRect().top - 8
      autoScrollSchedulerRef.current.markPerformed()
    } else {
      node.scrollTop = node.scrollHeight
      lastDistanceToBottomRef.current = 0
      userDetachedFromBottomRef.current = false
      shouldAutoScroll.current = true
      suppressAutoScrollRef.current = false
      autoScrollSchedulerRef.current.markPerformed()
    }
    hasInitialBottomAnchorRef.current = true
    allowAutoTopPaginationRef.current = true
    updateScrollDerivedState()
    // utterances is read only for the one-shot unread lookup; length still
    // drives re-evaluation like before.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, isVisible, isStorageHydrated, isInitialServerHydrationPending, utterances.length, updateScrollDerivedState, initialUnreadMessageCount, viewerUserId])

  // Preserve scroll position after prepending older utterances
  useLayoutEffect(() => {
    if (!isPaginatingRef.current || prevScrollHeightRef.current === null || !chatRef.current) return
    const node = chatRef.current
    node.scrollTop = resolvePrependScrollAnchorTop({
      previousScrollHeight: prevScrollHeightRef.current,
      nextScrollHeight: node.scrollHeight,
      previousScrollTop: prevScrollTopRef.current ?? node.scrollTop,
      maxScrollTop: node.scrollHeight - node.clientHeight,
    })
    prevScrollHeightRef.current = null
    prevScrollTopRef.current = null
    isPaginatingRef.current = false
    isLoadingOlderRef.current = false
    updateScrollDerivedState()
  }, [updateScrollDerivedState, utterances])

  const executeAutoScrollIfEligible = useCallback(() => {
    updateScrollDerivedState()

    if (
      !chatRef.current
      || !shouldAutoScroll.current
      || suppressAutoScrollRef.current
      || isPaginatingRef.current
      || isLoadingOlderRef.current
    ) {
      return false
    }

    const targetTop = chatRef.current.scrollHeight
    if (Math.abs(targetTop - chatRef.current.scrollTop) <= 1) return false

    chatRef.current.scrollTo({ top: targetTop, behavior: 'smooth' })
    updateScrollDerivedState()
    return true
  }, [updateScrollDerivedState])

  useEffect(() => {
    updateScrollDerivedState()
    if (LIVE_GROWTH_FOLLOW_MODE !== 'throttled') return
    autoScrollSchedulerRef.current.update({
      shouldAutoScroll: () => (
        !!chatRef.current
        && shouldAutoScroll.current
        && !suppressAutoScrollRef.current
        && !isPaginatingRef.current
        && !isLoadingOlderRef.current
      ),
      runAutoScroll: executeAutoScrollIfEligible,
    })

    return () => {
      clearPendingAutoScrollTimer()
    }
  }, [
    clearPendingAutoScrollTimer,
    demoTypingText,
    executeAutoScrollIfEligible,
    isConnecting,
    liveUtterances,
    updateScrollDerivedState,
    utterances,
  ])

  useEffect(() => {
    updateScrollDerivedState()
  }, [updateScrollDerivedState])

  useEffect(() => {
    const handleCopySuccess = () => {
      showFloatingToast(copyActionCopy.copiedToastLabel)
    }
    const handleToast = (event: Event) => {
      const label = (event as CustomEvent<{ label?: unknown }>).detail?.label
      if (typeof label === 'string' && label) showFloatingToast(label)
    }
    window.addEventListener(COPY_SUCCESS_EVENT, handleCopySuccess)
    window.addEventListener(CONVERSATION_TOAST_EVENT, handleToast)
    return () => {
      window.removeEventListener(COPY_SUCCESS_EVENT, handleCopySuccess)
      window.removeEventListener(CONVERSATION_TOAST_EVENT, handleToast)
      if (floatingToastTimerRef.current) clearTimeout(floatingToastTimerRef.current)
    }
  }, [copyActionCopy.copiedToastLabel, showFloatingToast])

  useEffect(() => {
    return () => {
      cancelScheduledScrollEventDerivedState()
      clearPendingAutoScrollTimer()
      clearScrollUiHideTimer()
    }
  }, [cancelScheduledScrollEventDerivedState, clearPendingAutoScrollTimer, clearScrollUiHideTimer])

  const showRipple = isReady && volume > VOLUME_THRESHOLD
  const rippleScale = showRipple ? 1 + (volume - VOLUME_THRESHOLD) * 5 : 1

  const committedUtteranceIds = useMemo(
    () => new Set(utterances.map((utterance) => utterance.id)),
    [utterances],
  )
  const draftUtteranceIds = useMemo(() => new Set(
    liveUtterances
      .filter((utterance) => !committedUtteranceIds.has(utterance.id))
      .map((utterance) => utterance.id),
  ), [committedUtteranceIds, liveUtterances])
  const displayUtterances = useMemo(() => fillSpeakerCountries(mergeDisplayUtterances({
    utterances,
    liveUtterances,
  })), [liveUtterances, utterances])

  // ── Earphone mode (auto-read) ────────────────────────────────────────────
  const draftUtterances = useMemo(
    () => liveUtterances.filter((utterance) => !committedUtteranceIds.has(utterance.id)),
    [committedUtteranceIds, liveUtterances],
  )
  const earphoneModeConversationKey = `${storageNamespace || ''}|${conversationId?.trim() || ''}`
  // Exactly what each bubble row receives: the default read language is the
  // language the room's collapsed bubbles show.
  const earphoneModeDisplay = useMemo<EarphoneModeDisplayContext>(() => ({
    preferredDisplayLanguage,
    preferredDisplayLanguages: normalizedPreferredDisplayLanguages,
    defaultDisplayLanguage: resolvedDefaultDisplayLanguage,
    languageOrder: normalizedDisplayLanguageOptions,
  }), [
    normalizedDisplayLanguageOptions,
    normalizedPreferredDisplayLanguages,
    preferredDisplayLanguage,
    resolvedDefaultDisplayLanguage,
  ])
  // The room's talk as the Hash Rush game hears it, in the language the
  // room's one-bubble view shows this viewer. Only while the game is here.
  // The room's Hash Rush game around the game itself, like a voice talk:
  // ask before starting or joining, offer someone else's game once, one game
  // per room (HashRushRoomPrompts.tsx, src/server/hash-rush/room-game.ts).
  const hashRushRoomEnabled = headerMode === 'conversation' && Boolean(conversationId) && isHashRushGameConfigured() && !isBlockedCounterpart && isVisible
  const latestAnnouncedHashRushSessionId = useMemo(() => {
    for (let index = displayUtterances.length - 1; index >= 0; index -= 1) {
      const sessionId = displayUtterances[index]?.hashRush?.sessionId
      if (sessionId) return sessionId
    }
    return null
  }, [displayUtterances])
  const { game: hashRushRoomGame, join: joinHashRushRoomGame, leave: leaveHashRushRoomGame } = useHashRushRoomGame({
    conversationId: conversationId ?? null,
    enabled: hashRushRoomEnabled,
    playing: hashRushGameActive,
    latestAnnouncedSessionId: latestAnnouncedHashRushSessionId,
  })
  const hashRushLiveSessionId = hashRushRoomGame?.sessionId ?? null
  // The game this viewer turned down in this room: not offered again, also
  // after the app restarts (kept on the device).
  const [declinedHashRush, setDeclinedHashRush] = useState<{ conversationId: string | null, sessionId: string | null } | null>(null)
  const declinedHashRushSessionId = declinedHashRush && declinedHashRush.conversationId === conversationId
    ? declinedHashRush.sessionId
    : readDeclinedInvite('hash-rush', conversationId)
  const setDeclinedHashRushSessionId = useCallback((sessionId: string | null) => {
    writeDeclinedInvite('hash-rush', conversationId, sessionId)
    setDeclinedHashRush({ conversationId: conversationId ?? null, sessionId })
  }, [conversationId])
  const enterHashRushGame = useCallback(() => {
    setHashRushGameActive(true)
    setHashRushGameOpen(true)
    void joinHashRushRoomGame()
  }, [joinHashRushRoomGame])
  // Quit: the game ends for this phone (not lowered), back to the chat. The
  // same game is not offered to this viewer again; its message still joins.
  // Others in the game room besides this phone, as the game last saw (null: not known).
  const hashRushOthersHereRef = useRef<number | null>(null)
  const quitHashRushGame = useCallback((alone?: boolean) => {
    setDeclinedHashRushSessionId(hashRushLiveSessionId)
    setHashRushGameOpen(false)
    setHashRushGameActive(false)
    setHashRushGameChatMode(null)
    // The last one out ends the room's game now, so its card stops offering it.
    // A game that never connected cannot say who else is in (null): it ends
    // too, and anyone still playing brings it back with their next heartbeat.
    const othersHere = hashRushOthersHereRef.current
    if (alone === true || othersHere === 0 || othersHere === null) void leaveHashRushRoomGame()
    hashRushOthersHereRef.current = null
  }, [hashRushLiveSessionId, leaveHashRushRoomGame, setDeclinedHashRushSessionId])
  // The Hash Rush page's main button: it was pressed on purpose, so no second question.
  const handleHashRushPageEnter = useCallback(() => {
    requestCloseMenuPanel()
    if (hashRushGameActive) setHashRushGameOpen(true)
    else enterHashRushGame()
  }, [enterHashRushGame, hashRushGameActive, requestCloseMenuPanel])
  const hashRushInvite = hashRushRoomEnabled && shouldOfferHashRushInvite({
    game: hashRushRoomGame,
    playing: hashRushGameActive,
    viewerUserId,
    declinedSessionId: declinedHashRushSessionId,
  }) ? hashRushRoomGame : null
  // One-time tip (per device) for the long-press "translate again", shown
  // the first time a room shows a finished translation. Held while a Hash Rush
  // invite card is up: the toast sat over the card's buttons.
  const retranslateTipCheckedRef = useRef(false)
  useEffect(() => {
    if (retranslateTipCheckedRef.current || !isVisible || !conversationId || !isStorageHydrated || hashRushInvite) return
    const hasFinishedTranslation = utterances.some((utterance) => (
      !utterance.recalled && !utterance.image
      && Object.entries(utterance.translations || {}).some(([language, text]) => (
        Boolean(text?.trim()) && utterance.translationFinalized?.[language] !== false
      ))
    ))
    if (!hasFinishedTranslation) return
    retranslateTipCheckedRef.current = true
    try {
      if (window.localStorage.getItem(RETRANSLATE_TIP_SHOWN_STORAGE_KEY)) return
      window.localStorage.setItem(RETRANSLATE_TIP_SHOWN_STORAGE_KEY, String(Date.now()))
    } catch {
      return
    }
    toast.message(messageRetranslateCopy(uiLocale).tip, { duration: 6000 })
  }, [conversationId, hashRushInvite, isStorageHydrated, isVisible, uiLocale, utterances])
  const hashRushRoom = useMemo<HashRushRoomState | null>(() => (
    hashRushRoomEnabled
      ? { liveSessionId: hashRushLiveSessionId, joined: hashRushGameActive, join: enterHashRushGame, open: hashRushGameOpen, reopen: () => setHashRushGameOpen(true), quit: () => quitHashRushGame() }
      : null
  ), [enterHashRushGame, hashRushGameActive, hashRushGameOpen, hashRushLiveSessionId, hashRushRoomEnabled, quitHashRushGame])

  const hashRushChatEntries = useMemo(() => (
    hashRushGameActive
      ? buildHashRushChatEntries({
          utterances: displayUtterances,
          draftIds: draftUtteranceIds,
          display: earphoneModeDisplay,
          viewerUserId,
          isSharedRoom: isMultiMember,
          // The native game floats every line over the map, whoever said it.
          keepUnknownSenders: true,
        })
      : NO_HASH_RUSH_CHAT_ENTRIES
  ), [displayUtterances, draftUtteranceIds, earphoneModeDisplay, hashRushGameActive, isMultiMember, viewerUserId])
  // L: the notice pick for this room while it is still a room language,
  // otherwise the room's display language.
  const earphoneModeReadLanguage = resolveEarphoneModeReadLanguage({
    // A room reopened from the list starts with no state of its own: the pick
    // made in it earlier in this session comes from the session store.
    pick: earphoneModeReadLanguagePick ?? readEarphoneModeSessionPick(earphoneModeConversationKey),
    conversationKey: earphoneModeConversationKey,
    display: earphoneModeDisplay,
  })
  // A call reads translations aloud in the same language speaker / earphone
  // mode would: the notice pick, otherwise the room's display language.
  useEffect(() => {
    if (!voiceTalkState.connected || !earphoneModeReadLanguage) return
    setVoiceTalkListenLang(earphoneModeReadLanguage)
  }, [earphoneModeReadLanguage, voiceTalkState.connected])
  const earphoneAutoReadSnapshot = useMemo<EarphoneAutoReadSnapshot>(() => ({
    conversationKey: earphoneModeConversationKey,
    committed: utterances,
    drafts: draftUtterances,
    // Only the translation into L is read.
    read: {
      readLanguage: earphoneModeReadLanguage,
      languageOrder: normalizedDisplayLanguageOptions,
    },
    viewerUserId,
  }), [
    draftUtterances,
    earphoneModeConversationKey,
    earphoneModeReadLanguage,
    normalizedDisplayLanguageOptions,
    utterances,
    viewerUserId,
  ])
  // Only the visible room reads, and only once its history is in (local cache
  // and first server hydration): entering a room with the mode on must not
  // read what was already there.
  const isEarphoneAutoReadHistoryReady = isStorageHydrated && !isInitialServerHydrationPending
  const shouldArmEarphoneAutoRead = earphoneModeGate.autoReadActive
    && isVisible
    && !isBlockedCounterpart
    && isEarphoneAutoReadHistoryReady
  const synthesizeBubbleTtsViaApiRef = useRef(synthesizeBubbleTtsViaApi)
  useEffect(() => {
    synthesizeBubbleTtsViaApiRef.current = synthesizeBubbleTtsViaApi
  }, [synthesizeBubbleTtsViaApi])

  useEffect(() => {
    const controller = new EarphoneAutoReadController({
      now: () => Date.now(),
      setTimer: (callback, delayMs) => window.setTimeout(callback, delayMs),
      clearTimer: (handle) => window.clearTimeout(handle as number),
      // Streamed clips (native stream player): one ahead, so a listener
      // holds at most two Soniox requests.
      prefetchLimit: () => (
        isNativeApp()
          && parseNativeTtsStreamCapability(readCachedNativeShellCapabilities())
          && lastTtsAnswerStreamedRef.current !== false
          ? EARPHONE_MODE_STREAM_PREFETCH_LIMIT
          : EARPHONE_MODE_PREFETCH_LIMIT
      ),
      synthesize: (target, signal) => synthesizeBubbleTtsViaApiRef.current({
        playbackKey: target.playbackKey,
        text: target.text,
        language: target.language,
        signal,
      }),
      isEngineIdle: () => (
        !isTtsProcessingRef.current
        && ttsQueueRef.current.length === 0
        && !(manualTtsPendingSeqRef.current !== null
          && manualTtsPendingSeqRef.current === manualTtsRequestSeqRef.current)
      ),
      canDispatch: () => earphoneAutoReadArmedRef.current && isEarphoneAutoReadGateOpenNow(),
      dispatch: (item: EarphoneAutoReadDispatchItem) => {
        ttsQueueRef.current = [{
          playbackKey: item.playbackKey,
          utteranceId: item.utteranceId,
          audioBlob: item.audioBlob,
          language: item.language,
          kind: item.kind,
          mode: 'auto',
          text: item.text,
        }]
        processTtsQueueRef.current()
      },
      onQueuedPlaybackKeysChange: (playbackKeys) => setEarphoneQueuedPlaybackKeys(playbackKeys),
    })
    earphoneAutoReadControllerRef.current = controller
    return () => {
      earphoneAutoReadArmedRef.current = false
      controller.disarm()
      if (earphoneAutoReadControllerRef.current === controller) {
        earphoneAutoReadControllerRef.current = null
      }
      if (earphoneAutoReadPumpTimerRef.current !== null) {
        window.clearTimeout(earphoneAutoReadPumpTimerRef.current)
        earphoneAutoReadPumpTimerRef.current = null
      }
    }
  }, [])

  // Rising edge -> new watermark; falling edge -> stop the auto clip and drop
  // auto items (the toggle keeps its value). Runs after every render because
  // the synchronous gate listener below may have closed the controller
  // between two renders that report the same armed value.
  useEffect(() => {
    const controller = earphoneAutoReadControllerRef.current
    if (!controller) return
    if (shouldArmEarphoneAutoRead) {
      if (!controller.isArmed()) {
        earphoneAutoReadArmedRef.current = true
        controller.arm(earphoneAutoReadSnapshot)
      }
      return
    }
    if (controller.isArmed() || earphoneAutoReadArmedRef.current) {
      earphoneAutoReadArmedRef.current = false
      controller.disarm()
      stopEarphoneAutoTtsPlayback()
    }
  })

  // Completion detector: every change to committed rows, drafts or display
  // languages (own voice, own typed, counterpart commits, hydration).
  useEffect(() => {
    earphoneAutoReadControllerRef.current?.update(earphoneAutoReadSnapshot)
  }, [earphoneAutoReadSnapshot])

  // An unplug or toggle-off must silence the auto clip before React renders.
  useEffect(() => {
    const closeWhenGateCloses = () => {
      if (!earphoneAutoReadArmedRef.current) return
      if (isEarphoneAutoReadGateOpenNow()) return
      earphoneAutoReadArmedRef.current = false
      earphoneAutoReadControllerRef.current?.disarm()
      stopEarphoneAutoTtsPlayback()
    }
    const unsubscribeRoute = subscribeNativeAudioRoute(closeWhenGateCloses)
    const unsubscribePreference = subscribeEarphoneModePreference(closeWhenGateCloses)
    return () => {
      unsubscribeRoute()
      unsubscribePreference()
    }
  }, [stopEarphoneAutoTtsPlayback])

  // A pick lasts one earphone-mode session: any on/off edge, from this room,
  // another room or another tab, drops it, so the next session starts from
  // the room's display language again.
  useEffect(() => subscribeEarphoneModePreference(() => {
    setEarphoneModeReadLanguagePick(null)
    // The capture source lasts one session too: every new one starts on the
    // default, the microphone plus device audio (page 2/2 of the notice shows
    // it, and what Start will open, before the first Start).
    setSttCaptureSourcePick('device_audio')
    setDeviceAudioOptIn(false)
    // A new session warns about the screen prompt again.
    screenCaptureNoticeAcknowledgedRef.current = false
  }), [])

  const handleEarphoneModeReadLanguageSelect = useCallback((language: string) => {
    const pick = { conversationKey: earphoneModeConversationKey, language }
    writeEarphoneModeSessionPick(pick)
    setEarphoneModeReadLanguagePick(pick)
  }, [earphoneModeConversationKey])

  // Contract A.4: re-read the route on mount (old shells ignore the message).
  useEffect(() => {
    requestNativeAudioRoute()
  }, [])

  const handleEarphoneModeToggle = useCallback(() => {
    // Locked in a voice talk: the panel's interpret button decides.
    if (voiceTalkJoinedRef.current) return
    const toggle = resolveEarphoneModeToggle(getEarphoneModePreferenceSnapshot())
    writeEarphoneModeEnabled(toggle.nextEnabled)
    if (toggle.requestRoute) requestNativeAudioRoute()
    // Turned on without earphones in speaker mode, the notice does not ask
    // what to translate: stay on the microphone even if earphones go in later,
    // so screen recording is only ever started from a question that was asked.
    if (toggle.nextEnabled && isSpeakerModeClient() && !getNativeAudioRouteSnapshot().earphonesConnected) {
      setSttCaptureSourcePick('microphone')
    }
    if (toggle.nextEnabled && !(isNativeApp() && isLikelyIOSPlatform())) {
      // A user gesture: unlock the HTML audio element for clips that start
      // later without one (Android app, mobile web).
      void primeAudioPlayback(true)
    }
    if (toggle.showNotice) setEarphoneModeNoticeOpen(true)
  }, [primeAudioPlayback])

  const closeEarphoneModeNotice = useCallback(() => {
    setEarphoneModeNoticeOpen(false)
  }, [])

  const isEarphoneModeOn = earphoneModeGate.controlVisible && earphoneModeEnabled
  const earphoneModeControlLabel = earphoneModeGate.waitingForEarphones
    ? `${earphoneModeCopy.label}, ${earphoneModeCopy.waitingLabel}`
    : earphoneModeCopy.label
  // The voice-mode phone button and the keyboard-mode "+" menu item do the
  // same: during a call ask to leave, otherwise ask to start (or join) one.
  const handleVoiceTalkPress = useCallback(() => {
    if (resolveVoiceTalkButtonPress(voiceTalkState) === 'confirm_leave') {
      setVoiceTalkLeaveSignal((n) => n + 1)
    } else {
      setVoiceTalkOpenSignal((n) => n + 1)
    }
  }, [voiceTalkState])
  const voiceTalkMenuItem = useMemo<ConversationImageComposerVoiceTalk | undefined>(() => (
    headerMode === 'conversation' && conversationId && voiceTalkAvailable
      ? {
          label: roomManagementCopy.voiceTalkMenuItemLabel,
          active: voiceTalkState.live || voiceTalkState.joined,
          onSelect: handleVoiceTalkPress,
        }
      : undefined
  ), [conversationId, handleVoiceTalkPress, headerMode, roomManagementCopy.voiceTalkMenuItemLabel, voiceTalkAvailable, voiceTalkState.joined, voiceTalkState.live])
  const earphoneModeMenuItem = useMemo<ConversationImageComposerEarphoneMode | undefined>(() => (
    earphoneModeGate.controlVisible
      ? {
          enabled: earphoneModeEnabled,
          waiting: earphoneModeGate.waitingForEarphones,
          speaker: speakerModeOnSpeaker,
          readLanguage: earphoneModeEnabled ? earphoneModeReadLanguage : null,
          label: earphoneModeCopy.label,
          stateLabel: earphoneModeEnabled ? earphoneModeCopy.onStateLabel : earphoneModeCopy.offStateLabel,
          waitingLabel: earphoneModeCopy.waitingLabel,
          disabled: voiceTalkState.joined,
          onToggle: handleEarphoneModeToggle,
        }
      : undefined
  ), [
    voiceTalkState.joined,
    earphoneModeCopy,
    earphoneModeEnabled,
    earphoneModeGate.controlVisible,
    earphoneModeGate.waitingForEarphones,
    handleEarphoneModeToggle,
    earphoneModeReadLanguage,
    speakerModeOnSpeaker,
  ])
  const nativePipState = useMemo<NativePipState>(() => ({
    conversationId: conversationId?.trim() || '',
    displayMode: bubbleDisplayMode,
    emptyLabel: roomManagementCopy.pictureInPictureEmptyLabel,
    messages: displayUtterances
      .filter((utterance) => utterance.originalText.trim())
      .slice(-4)
      .map((utterance) => buildNativePipMessage(utterance, {
        displayMode: bubbleDisplayMode,
        defaultDisplayLanguage: resolvedDefaultDisplayLanguage,
        roomLanguageOrder: normalizedDisplayLanguageOptions,
        hiddenLanguages: othersOnlyLanguages,
        viewerUserId,
        isInterim: draftUtteranceIds.has(utterance.id),
      })),
    }), [bubbleDisplayMode, conversationId, displayUtterances, draftUtteranceIds, normalizedDisplayLanguageOptions, othersOnlyLanguages, resolvedDefaultDisplayLanguage, roomManagementCopy, viewerUserId])

  nativePipStateRef.current = nativePipState

  useEffect(() => {
    if (!isNativeIosPipAvailable || !nativePipActiveRef.current || !nativePipState.conversationId) return

    postNativePipCommand({
      type: 'native_pip_update',
      payload: nativePipState,
    })
  }, [isNativeIosPipAvailable, nativePipState])

  useEffect(() => {
    if (!isNativeIosPipAvailable || !conversationId?.trim()) return

    const scopedConversationId = conversationId.trim()
    return () => {
      nativePipActiveRef.current = false
      nativePipPlaybackRequestRef.current = null
      nativePipPlaybackGenerationRef.current += 1
      if (nativePipConversationIdRef.current === scopedConversationId) {
        nativePipConversationIdRef.current = ''
      }
      postNativePipCommand({
        type: 'native_pip_stop',
        payload: { conversationId: scopedConversationId },
      })
    }
  }, [conversationId, isNativeIosPipAvailable])

  const handleNativePipStart = useCallback(() => {
    const state = nativePipStateRef.current
    if (!isNativeIosPipAvailable || !state?.conversationId) return

    nativePipLastSyncedPlaybackStateRef.current = null
    postNativePipCommand({
      type: 'native_pip_start',
      payload: state,
    })
  }, [isNativeIosPipAvailable])
  // From the hamburger menu: close it first so the room is what goes into the PiP window.
  const handlePipMenuItemPress = useCallback(() => {
    requestCloseMenuPanel()
    window.setTimeout(handleNativePipStart, 250)
  }, [handleNativePipStart, requestCloseMenuPanel])
  const pipMenuItem = useMemo(() => (
    isNativeIosPipAvailable && headerMode === 'conversation' && conversationId
      ? { label: roomManagementCopy.pictureInPictureButtonLabel, onSelect: handleNativePipStart }
      : undefined
  ), [conversationId, handleNativePipStart, headerMode, isNativeIosPipAvailable, roomManagementCopy.pictureInPictureButtonLabel])

  // The bottom bar's round "+": a KakaoTalk-style panel in the keyboard's
  // place with photo, voice talk, PiP, earphone mode and the input-mode switch.
  // Open for the input mode it was opened in; switching modes or the menu /
  // game covering the bar hides it.
  const actionPanelOpen = actionPanelOpenFor === (composerShown ? 'text' : 'voice')
    && !menuOpen
    && !hashRushGameChatShown
  const setActionPanelOpen = useCallback((open: boolean) => {
    setActionPanelOpenFor(open ? (composerShown ? 'text' : 'voice') : null)
  }, [composerShown])
  const photoPickerRef = useRef<((restoreTo?: unknown) => void) | null>(null)
  // The voice talk question was opened from the "+" panel in keyboard mode.
  const voiceTalkPromptKeyboardReturnRef = useRef(false)
  const handleVoiceTalkStartPromptCancel = useCallback(() => {
    if (!voiceTalkPromptKeyboardReturnRef.current) return
    voiceTalkPromptKeyboardReturnRef.current = false
    // Inside the Cancel tap: iOS only raises the keyboard from a touch.
    if (composerShown) focusComposerTextarea()
  }, [composerShown, focusComposerTextarea])
  useEffect(() => {
    if (!actionPanelOpen) return
    return listenForTapOutside(() => bottomBarRef.current, slideActionPanelDown)
  }, [actionPanelOpen, slideActionPanelDown])
  const actionPanelClosing = actionPanelSlidingDown && !actionPanelOpen
  const actionPanelHeightPx = resolveChatActionPanelHeightPx(lastKeyboardHeightPx)
  const conversationImageCopy = useMemo(() => resolveConversationImageCopy(uiLocale), [uiLocale])
  const handleActionPanelToggle = useCallback(() => {
    if (actionPanelOpen) {
      if (composerShown) holdActionPanelRoomForKeyboard()
      setActionPanelOpen(false)
      if (composerShown) focusComposerTextarea()
      return
    }
    if (composerShown) composerTextareaRef.current?.blur()
    setActionPanelOpen(true)
  }, [actionPanelOpen, composerShown, focusComposerTextarea, holdActionPanelRoomForKeyboard, setActionPanelOpen])
  // Not in the call screen of a 1:1 voice talk, and not under the room's game.
  const watchAvailable = headerMode === 'conversation' && Boolean(conversationId && viewerUserId) && !isDuoCall && !isBlockedCounterpart
  const watchShown = watchAvailable && isVisible && !hashRushGameActive
  const watchTogether = useWatchTogether(watchAvailable ? conversationId ?? null : null, watchShown)
  const watchHidden = watchHiddenFor !== null && watchHiddenFor === conversationId
  const watchOn = watchTogether.watch !== null
  const voiceMessageAvailable = Boolean(conversationId && viewerUserId) && !isDuoCall && !hashRushGameChatShown
  const voiceMessageBarShown = voiceMessageAvailable && voiceMessageBarFor === conversationId
    && !isSttSessionRunning && !voiceTalkState.joined
  // The keyboard comes back after a recording only if it was up before it.
  const voiceMessageKeyboardReturnRef = useRef(false)
  const openVoiceMessageBar = useCallback(() => {
    if (!conversationId) return
    voiceMessageKeyboardReturnRef.current = Boolean(composerTextareaRef.current) && document.activeElement === composerTextareaRef.current
    // Drawn at once: the recording starts inside this tap (iOS).
    flushSync(() => setVoiceMessageBarFor(conversationId))
  }, [conversationId])
  const closeVoiceMessageBar = useCallback(() => {
    // Drawn at once, so the keyboard still rises from this tap (iOS).
    flushSync(() => setVoiceMessageBarFor(null))
    if (composerShown && voiceMessageKeyboardReturnRef.current) focusComposerTextarea()
  }, [composerShown, focusComposerTextarea])
  // Another screen over the room: nobody sees that it is still recording.
  useEffect(() => { if (!isVisible) setVoiceMessageBarFor(null) }, [isVisible])
  const handleVoiceMessageSent = useCallback(() => { void refreshConversationMessages('push') }, [refreshConversationMessages])
  const { voices: outgoingVoices, send: sendVoiceMessage, retry: retryVoiceMessage, discard: discardVoiceMessage } = useOutgoingVoiceMessages({ locale: uiLocale, onSent: handleVoiceMessageSent })
  const shownOutgoingVoices = useMemo(
    () => outgoingVoices.length === 0 ? outgoingVoices : outgoingVoicesToShow(outgoingVoices, conversationId, new Set(utterances.map((utterance) => utterance.id))),
    [conversationId, outgoingVoices, utterances],
  )
  // One just sent is always brought into view, as a typed message is.
  const outgoingVoiceCountRef = useRef(0)
  useEffect(() => {
    if (shownOutgoingVoices.length > outgoingVoiceCountRef.current) handleScrollToBottom()
    outgoingVoiceCountRef.current = shownOutgoingVoices.length
  }, [handleScrollToBottom, shownOutgoingVoices.length])
  const handleVoiceMessageSend = useCallback((recording: VoiceRecording) => {
    if (!conversationId) return
    sendVoiceMessage(conversationId, recording, replyTarget)
    setReplyTarget(null)
  }, [conversationId, replyTarget, sendVoiceMessage])
  const handlePhotoSent = useCallback(() => {
    setReplyTarget(null)
    // Brought into view once it is in the list, however far up the answered message is.
    void refreshConversationMessages('push').finally(() => {
      requestAnimationFrame(() => requestAnimationFrame(handleScrollToBottom))
    })
  }, [handleScrollToBottom, refreshConversationMessages])
  const actionPanelItems = useMemo<ChatActionPanelItem[]>(() => {
    const items: ChatActionPanelItem[] = []
    const closeThen = (action: () => void) => () => { setActionPanelOpen(false); action() }
    // Voice mode has the photo and keyboard buttons in the bar itself: its "+" is
    // just voice talk and PiP.
    if (composerShown && conversationId && viewerUserId) {
      items.push({
        key: 'photo',
        label: conversationImageCopy.choose,
        icon: <ImageIcon size={22} strokeWidth={2} />,
        // The panel took the keyboard; the chooser gives it back to the
        // composer when it is cancelled, the preview is closed or the photo sent.
        onSelect: closeThen(() => photoPickerRef.current?.(composerTextareaRef.current)),
      })
    }
    // The recording itself (owner, 2026-12-24). Not while speech-to-text or a
    // call has the microphone.
    if (voiceMessageAvailable) {
      items.push({
        key: 'voice-message',
        label: resolveVoiceMessageCopy(uiLocale).name,
        icon: <AudioLines size={22} strokeWidth={2} />,
        disabled: isSttSessionRunning || voiceTalkState.joined,
        onSelect: closeThen(openVoiceMessageBar),
      })
    }
    // The call screen of a 1:1 voice talk (owner, 2026-11-26): its "+" is a
    // photo and PiP only; the call has its own buttons for the rest.
    if (isDuoCall) {
      if (pipMenuItem) {
        items.push({
          key: 'pip',
          label: pipMenuItem.label,
          icon: <PictureInPicture2 size={21} strokeWidth={2} />,
          onSelect: closeThen(pipMenuItem.onSelect),
        })
      }
      return items
    }
    if (voiceTalkMenuItem) {
      items.push({
        key: 'voice-talk',
        label: voiceTalkMenuItem.label,
        icon: <Phone size={21} strokeWidth={2} />,
        active: voiceTalkMenuItem.active,
        // The panel took the keyboard: cancelling the question gives it back.
        onSelect: closeThen(() => {
          voiceTalkPromptKeyboardReturnRef.current = composerShown
          voiceTalkMenuItem.onSelect()
        }),
      })
    }
    // In an open room only the host puts something on; the others can open what is on.
    if (watchAvailable && (watchTogether.canControl || (watchOn && watchHidden))) {
      items.push({
        key: 'watch-together',
        label: watchTogetherCopy(uiLocale).name,
        icon: <MonitorPlay size={21} strokeWidth={2} />,
        active: watchOn,
        onSelect: closeThen(() => {
          if (watchOn && watchHidden) setWatchHiddenFor(null)
          else setWatchSheetFor(conversationId ?? null)
        }),
      })
    }
    if (pipMenuItem) {
      items.push({
        key: 'pip',
        label: pipMenuItem.label,
        icon: <PictureInPicture2 size={21} strokeWidth={2} />,
        onSelect: closeThen(pipMenuItem.onSelect),
      })
    }
    // Voice mode keeps the earphone / speaker button in the bar itself.
    if (composerShown && earphoneModeMenuItem) {
      items.push({
        key: 'earphone-mode',
        label: earphoneModeMenuItem.label,
        icon: earphoneModeMenuItem.speaker ? <Volume2 size={21} strokeWidth={2} /> : <Headphones size={21} strokeWidth={2} />,
        active: earphoneModeMenuItem.enabled,
        disabled: earphoneModeMenuItem.disabled,
        // Stays open: the state shows on the icon, and its notice may follow.
        onSelect: earphoneModeMenuItem.onToggle,
      })
    }
    if (composerShown) {
      items.push({
        key: 'voice-mode',
        label: composerCopy.switchToVoiceModeLabel,
        icon: <Mic size={21} strokeWidth={2} />,
        onSelect: closeThen(handleToggleComposer),
      })
    }
    return items
  }, [
    composerCopy.switchToVoiceModeLabel,
    composerShown,
    conversationId,
    conversationImageCopy.choose,
    earphoneModeMenuItem,
    handleToggleComposer,
    isDuoCall,
    isSttSessionRunning,
    openVoiceMessageBar,
    pipMenuItem,
    setActionPanelOpen,
    uiLocale,
    viewerUserId,
    voiceMessageAvailable,
    voiceTalkMenuItem,
    voiceTalkState.joined,
    watchAvailable,
    watchHidden,
    watchOn,
    watchTogether.canControl,
  ])

  const syncNativePipPlaybackState = useCallback((playing: boolean, scopedConversationId?: string) => {
    if (!isNativeIosPipAvailable) return
    const nextConversationId = (scopedConversationId || nativePipConversationIdRef.current).trim()
    if (!nextConversationId) return

    const previous = nativePipLastSyncedPlaybackStateRef.current
    if (previous?.conversationId === nextConversationId && previous.playing === playing) return

    const posted = postNativePipCommand({
      type: 'native_pip_playback_state',
      payload: {
        conversationId: nextConversationId,
        playing,
      },
    })
    if (posted) {
      nativePipLastSyncedPlaybackStateRef.current = {
        conversationId: nextConversationId,
        playing,
      }
    }
  }, [isNativeIosPipAvailable])

  useEffect(() => {
    if (!isNativeIosPipAvailable || typeof window === 'undefined') return

    const handleNativePipEvent = (event: Event) => {
      const detail = parseNativePipEvent((event as CustomEvent<unknown>).detail)
      if (!detail) return

      const currentConversationId = nativePipConversationIdRef.current
      if (detail.conversationId && detail.conversationId !== currentConversationId) return

      if (detail.type === 'started') {
        if (!currentConversationId) return
        if (!nativePipActiveRef.current) {
          nativePipPlaybackGenerationRef.current += 1
        }
        nativePipActiveRef.current = true
        nativePipLastSyncedPlaybackStateRef.current = null

        const state = nativePipStateRef.current
        if (state?.conversationId === currentConversationId) {
          postNativePipCommand({
            type: 'native_pip_update',
            payload: state,
          })
        }
        syncNativePipPlaybackState(nativePipSttRunningRef.current, currentConversationId)
        return
      }

      if (detail.type === 'stopped' || detail.type === 'failed') {
        nativePipActiveRef.current = false
        nativePipPlaybackRequestRef.current = null
        nativePipPlaybackGenerationRef.current += 1
        nativePipLastSyncedPlaybackStateRef.current = null
        return
      }

      if (!currentConversationId || detail.conversationId !== currentConversationId) return
      if (!nativePipActiveRef.current) {
        // Recover if a playback event arrives after a WebView reload but before
        // the cached lifecycle event has been replayed.
        nativePipActiveRef.current = true
        nativePipPlaybackGenerationRef.current += 1
      }
      nativePipLastSyncedPlaybackStateRef.current = null

      const desiredPlaying = detail.playing
      if (nativePipPlaybackRequestRef.current === desiredPlaying) return
      nativePipPlaybackRequestRef.current = desiredPlaying
      const requestGeneration = nativePipPlaybackGenerationRef.current

      nativePipPlaybackQueueRef.current = nativePipPlaybackQueueRef.current
        .catch(() => {})
        .then(async () => {
          if (
            !nativePipActiveRef.current
            || nativePipPlaybackGenerationRef.current !== requestGeneration
            || nativePipConversationIdRef.current !== currentConversationId
          ) {
            return
          }

          if (desiredPlaying) {
            await nativePipStartRecordingRef.current()
          } else {
            await nativePipStopRecordingRef.current({ forceNativeStop: true })
          }
        })
        .catch((error: unknown) => {
          if (process.env.NODE_ENV !== 'production') {
            const message = error instanceof Error ? error.message : String(error)
            console.warn(`[NativePiP] STT playback control failed: ${message}`)
          }
        })
        .finally(() => {
          if (
            !nativePipActiveRef.current
            || nativePipPlaybackGenerationRef.current !== requestGeneration
            || nativePipPlaybackRequestRef.current !== desiredPlaying
          ) {
            return
          }
          nativePipPlaybackRequestRef.current = null
          syncNativePipPlaybackState(nativePipSttRunningRef.current, currentConversationId)
        })
    }

    window.addEventListener(NATIVE_PIP_WEB_EVENT, handleNativePipEvent)
    const cachedEvent = (window as unknown as Window & Record<string, unknown>)[NATIVE_PIP_WEB_STATE_KEY]
    if (cachedEvent) {
      handleNativePipEvent(new CustomEvent(NATIVE_PIP_WEB_EVENT, { detail: cachedEvent }))
    }

    return () => {
      window.removeEventListener(NATIVE_PIP_WEB_EVENT, handleNativePipEvent)
    }
  }, [isNativeIosPipAvailable, syncNativePipPlaybackState])

  useEffect(() => {
    if (!isNativeIosPipAvailable || !nativePipActiveRef.current || !conversationId?.trim()) return
    syncNativePipPlaybackState(isSttSessionRunning, conversationId.trim())
  }, [conversationId, isNativeIosPipAvailable, isSttSessionRunning, syncNativePipPlaybackState])

  nativePipStartRecordingRef.current = handleStartRecording
  nativePipStopRecordingRef.current = handleStopRecording

  const displayUtteranceIds = useMemo(
    () => displayUtterances.map((utterance) => utterance.id),
    [displayUtterances],
  )
  const animatedDisplayUtteranceIds = useMemo(
    () => resolveAnimatedLiveDemoMessageIds({
      previousIds: previousDisplayUtteranceIdsRef.current,
      nextIds: displayUtteranceIds,
      maxAnimatedMessages: 1,
    }),
    [displayUtteranceIds],
  )
  // Interleaves "{name} left" and "{inviter} invited {invitee}" notices into
  // the message timeline by timestamp — display-only merge, kept separate
  // from displayUtterances so every existing scroll/animation/draft-tracking
  // consumer above keeps reading message-only data untouched.
  const timelineItems = useMemo<LivePhoneDemoTimelineItem[]>(() => {
    const items: LivePhoneDemoTimelineItem[] = displayUtterances.map((utterance) => ({
      kind: 'message',
      timestampMs: utteranceOrderTime(utterance),
      utterance,
    }))
    for (const notice of leaveNotices) {
      items.push({ kind: 'leave-notice', timestampMs: notice.leftAtMs, notice })
    }
    for (const notice of inviteNotices) {
      items.push({ kind: 'invite-notice', timestampMs: notice.invitedAtMs, notice })
    }
    for (const notice of visibleVoiceTalkNotices(voiceTalkNotices)) {
      items.push({ kind: 'voice-talk-notice', timestampMs: notice.atMs, notice })
    }
    items.sort((a, b) => a.kind === 'message' && b.kind === 'message'
      ? compareUtteranceOrder(a.utterance, b.utterance) : a.timestampMs - b.timestampMs)

    // Splice in a date-divider wherever the local calendar day advances.
    // Items with no real timestamp (timestampMs <= 0) neither trigger nor
    // count toward a transition, so they can't produce a bogus 1970 divider.
    const itemsWithDateDividers: LivePhoneDemoTimelineItem[] = []
    let lastDayStartMs: number | null = null
    for (const item of items) {
      if (item.timestampMs > 0) {
        const dayStartMs = startOfLocalDay(new Date(item.timestampMs)).getTime()
        if (dayStartMs !== lastDayStartMs) {
          itemsWithDateDividers.push({ kind: 'date-divider', timestampMs: dayStartMs, dayStartMs })
          lastDayStartMs = dayStartMs
        }
      }
      itemsWithDateDividers.push(item)
    }
    return itemsWithDateDividers
  }, [displayUtterances, leaveNotices, inviteNotices, voiceTalkNotices])

  useEffect(() => {
    previousDisplayUtteranceIdsRef.current = displayUtteranceIds
  }, [displayUtteranceIds])

  // The room's photos in conversation order: the photo viewer pages through them.
  const roomImages = useMemo(() => collectConversationImages(displayUtterances), [displayUtterances])

  const isUsageLimited = typeof usageLimitSec === 'number'
  const remainingSec = isUsageLimited
    ? Math.max(0, usageLimitSec - usageSec)
    : null
  const usagePercent = isUsageLimited
    ? Math.min(100, (usageSec / usageLimitSec) * 100)
    : null
  const storedMessageCountLabel = formatLivePhoneDemoMessageCount(persistedUtteranceCount)
  const showScrollToBottom = scrollMetrics.distanceToBottom > SCROLL_TO_BOTTOM_BUTTON_THRESHOLD_PX
  // "…" while requested / queued / synthesizing (manual and auto), animated
  // bars only while the current clip's audio is really playing.
  // In a call the interpreter reads aloud: its line plays like a bubble read by this phone.
  const voiceTalkReadingPlaybackKey = voiceTalkState.joined && voiceTalkReading
    ? buildTranslationBubblePlaybackKey(buildVoiceCaptionClientMessageId(voiceTalkReading.lineId), voiceTalkReading.lang)
    : null
  const bubbleTtsIndicatorsByUtteranceId = useMemo(() => groupBubbleTtsIndicatorsByUtterance(
    resolveBubbleTtsIndicatorKeys({
      current: speakingItem
        ? { playbackKey: speakingItem.playbackKey, started: speakingItem.started }
        : voiceTalkReadingPlaybackKey ? { playbackKey: voiceTalkReadingPlaybackKey, started: true } : null,
      pendingManualPlaybackKey: pendingManualTtsTarget?.playbackKey,
      queuedAutoPlaybackKeys: earphoneQueuedPlaybackKeys,
    }),
  ), [earphoneQueuedPlaybackKeys, pendingManualTtsTarget, speakingItem, voiceTalkReadingPlaybackKey])
  const scrollDateTop = Math.max(
    16,
    Math.min(
      scrollMetrics.clientHeight - 16,
      scrollMetrics.thumbTop + (scrollMetrics.thumbHeight / 2),
    ),
  )
  const navSurfaceClassName = 'bg-white'
  const viewportWidthPx = useViewportWidthPx()
  const legacyNativeTopInsetPxFromQuery = useNativeInsetPx('nativeTopInsetPx')
  const legacyNativeBottomInsetPxFromQuery = useNativeInsetPx('nativeBottomInsetPx')
  const nativeConversationTopInsetPxFromQuery = useNativeInsetPx('nativeConversationTopInsetPx')
  const nativeConversationBottomInsetPxFromQuery = useNativeInsetPx('nativeConversationBottomInsetPx')
  // Treat a layout-reported 0 as "no inset for this edge right now" so the
  // URL query fallback still drives conversation spacer/scroll-to-bottom
  // math before the conversation-zone banner_layout event arrives. Without
  // this, `0 ?? query` short-circuits to 0 and leaves the transcript glued
  // to the banner on Android where the list-zone emit fires first.
  const nativeTopInsetPx = (nativeBannerLayout?.topInsetPx ?? 0) > 0
    ? (nativeBannerLayout!.topInsetPx)
    : (nativeConversationTopInsetPxFromQuery > 0
        ? nativeConversationTopInsetPxFromQuery
        : (legacyNativeBannerPositionFromQuery === 'top' ? legacyNativeTopInsetPxFromQuery : 0))
  const nativeBottomInsetPx = (nativeBannerLayout?.bottomInsetPx ?? 0) > 0
    ? (nativeBannerLayout!.bottomInsetPx)
    : (nativeConversationBottomInsetPxFromQuery > 0
        ? nativeConversationBottomInsetPxFromQuery
        : (legacyNativeBannerPositionFromQuery === 'bottom' ? legacyNativeBottomInsetPxFromQuery : 0))
  const estimatedNativeBannerInsetPx = resolveEstimatedNativeBannerInsetPx(viewportWidthPx)
  const effectiveNativeTopInsetPx = isNativeAppRuntime && displayedAdBannerPosition === 'top'
    ? resolveEffectiveNativeBannerInsetPx(nativeTopInsetPx, estimatedNativeBannerInsetPx)
    : nativeTopInsetPx
  const effectiveNativeBottomContentInsetPx = isNativeAppRuntime && displayedAdBannerPosition === 'bottom'
    ? resolveEffectiveNativeBannerInsetPx(nativeBottomInsetPx, estimatedNativeBannerInsetPx)
    : nativeBottomInsetPx
  const effectiveNativeBottomBannerInsetPx = resolveNativeBottomBannerOverlayInsetPx({
    isNativeAppRuntime,
    displayedAdBannerPosition,
    reportedBottomInsetPx: effectiveNativeBottomContentInsetPx,
    bottomBarClearancePx: nativeBottomBarClearancePx,
    estimatedBottomBannerInsetPx: estimatedNativeBannerInsetPx,
  })
  // While the composer is up over Hash Rush, only its own keyboard lifts it;
  // a keyboard the game opens is the game's.
  const activeKeyboardInsetPx = composerShown && (!hashRushGameChatShown || isComposerTextareaFocused) ? keyboardViewportInsetPx : 0
  // The room's talk and composer inside the native game (room-chat.ts). How
  // much of the game's foot the quick chat and the composer cover while up
  // (the keyboard under them included): the game stands its conversation on it.
  const hashRushQuickChatRef = useRef<HTMLDivElement | null>(null)
  const [hashRushGameDockHeightPx, setHashRushGameDockHeightPx] = useState(0)
  useLayoutEffect(() => {
    if (!hashRushGameChatShown) return
    const root = liveDemoRootRef.current
    const quickChat = hashRushQuickChatRef.current
    const bottomBar = bottomBarRef.current
    if (!root || !quickChat) return
    const measure = () => {
      const height = Math.max(0, Math.round(root.getBoundingClientRect().bottom - quickChat.getBoundingClientRect().top))
      setHashRushGameDockHeightPx((current) => (current === height ? current : height))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    observer.observe(quickChat)
    if (bottomBar) observer.observe(bottomBar)
    return () => observer.disconnect()
  }, [activeKeyboardInsetPx, composerShown, hashRushGameChatShown])
  const hashRushGameUtterancesById = useMemo(() => (
    hashRushGameActive ? new Map(displayUtterances.map((utterance) => [utterance.id, utterance])) : null
  ), [displayUtterances, hashRushGameActive])
  // One room message the room's own way, always as one bubble in this viewer's language.
  const renderHashRushGameMessage = useCallback((id: string) => {
    const utterance = hashRushGameUtterancesById?.get(id)
    if (!utterance) return null
    return (
      <MemoizedLivePhoneDemoChatMessageRow
        utterance={utterance}
        uiLocale={uiLocale}
        preferredDisplayLanguage={preferredDisplayLanguage}
        preferredDisplayLanguages={normalizedPreferredDisplayLanguages}
        defaultDisplayLanguage={resolvedDefaultDisplayLanguage}
        languageOrder={normalizedDisplayLanguageOptions}
        hiddenLanguages={othersOnlyLanguages}
        isDraft={false}
        onPlayOriginal={handlePlayOriginalBubbleTts}
        onPlayTranslation={handlePlayTranslationBubbleTts}
        bubbleTextClassName={chatBubbleTextClassName}
        shouldAnimateEntrance={false}
        viewerUserId={viewerUserId}
        onOpenProfile={handleOpenProfileForBubble}
        bubbleDisplayMode="collapsed"
        isGroupContinuation={false}
      />
    )
  }, [
    chatBubbleTextClassName,
    handleOpenProfileForBubble,
    handlePlayOriginalBubbleTts,
    handlePlayTranslationBubbleTts,
    hashRushGameUtterancesById,
    normalizedDisplayLanguageOptions,
    normalizedPreferredDisplayLanguages,
    othersOnlyLanguages,
    preferredDisplayLanguage,
    resolvedDefaultDisplayLanguage,
    uiLocale,
    viewerUserId,
  ])
  const hashRushGameChat = useMemo<HashRushRoomChat>(() => ({
    entries: hashRushChatEntries,
    renderMessage: renderHashRushGameMessage,
    canWrite: Boolean(conversationId) && !isBlockedCounterpart,
    open: hashRushGameChatShown,
    dockHeightPx: hashRushGameDockHeightPx,
    interpreting: isReady,
    // The game's button hands over its click event, not an input mode.
    onOpen: () => openHashRushGameChat(),
    onClose: closeHashRushGameChat,
  }), [
    closeHashRushGameChat,
    conversationId,
    hashRushChatEntries,
    hashRushGameChatShown,
    hashRushGameDockHeightPx,
    isBlockedCounterpart,
    isReady,
    openHashRushGameChat,
    renderHashRushGameMessage,
  ])
  const scrollToBottomButtonBottomPx = resolveScrollToBottomButtonBottomPx({
    baseBottomPx: SCROLL_TO_BOTTOM_BUTTON_BOTTOM_PX,
    isNativeAppRuntime,
    displayedAdBannerPosition,
    bottomBannerInsetPx: effectiveNativeBottomBannerInsetPx,
  })
  const copyToastBottomOffsetPx = scrollToBottomButtonBottomPx + SCROLL_TO_BOTTOM_BUTTON_SIZE_PX + 12
  const nativeChatTopSpacerPx = Math.max(0, Math.round(effectiveNativeTopInsetPx))
  const nativeChatBottomSpacerPx = Math.max(0, Math.round(effectiveNativeBottomBannerInsetPx))
  // The voice room's stage covers the top of the room: the chat starts below it.
  const baseChatPaddingTop = trialTopInsetPx && trialTopInsetPx > 0 ? `${trialTopInsetPx}px` : '0.625rem'
  const roomTopHeightPx = useHeldRoomTopHeight(voiceRoomStageHeightPx, isDuoCall) + watchHeightPx
  useStillRowsUnderRoomTop(chatRef, roomTopHeightPx)
  const chatPaddingTop = roomTopHeightPx > 0 && !(trialTopInsetPx && trialTopInsetPx > 0)
    ? `${roomTopHeightPx + 10}px`
    : baseChatPaddingTop
  const chatPaddingBottom = '0.625rem'
  useNoTextSelectionInRoom()
  const chatViewportStyle = useMemo<CSSProperties>(() => ({
    WebkitOverflowScrolling: 'touch',
    overscrollBehaviorY: 'contain',
    touchAction: 'pan-y',
    willChange: 'scroll-position',
    // A long press opens the bubble's own menu; without this, iOS WebKit
    // selects the nearest selectable text instead (language dividers, read
    // receipts, times, the expand toggle), as if dragged with a mouse.
    WebkitUserSelect: 'none',
    userSelect: 'none',
    WebkitTouchCallout: 'none',
    paddingTop: chatPaddingTop,
    // A message gone to stands under the voice room's stage, not behind it.
    scrollPaddingTop: roomTopHeightPx,
    paddingBottom: chatPaddingBottom,
    paddingLeft: 'max(calc(env(safe-area-inset-left) + 6px), 10px)',
    paddingRight: 'max(calc(env(safe-area-inset-right) + 6px), 10px)',
  }), [chatPaddingBottom, chatPaddingTop, roomTopHeightPx])
  const showEmptyState = shouldShowConversationEmptyState({
    utteranceCount: utterances.length,
    liveUtteranceCount: liveUtterances.length,
    hasPartialTranscript: Boolean(partialTranscript),
    hasDemoTypingText: Boolean(demoTypingText),
    hasDemoTypingLanguage: Boolean(demoTypingLang),
    isDemoAnimating,
    isError,
    isLimitReached,
    hasComposerDraft: composerHasDraft,
  })
  const bottomBarTopPaddingPx = composerShown
    ? COMPOSER_MODE_TOP_MARGIN_PX
    : VOICE_MODE_TOP_MARGIN_PX
  const bottomBarBottomMarginPx = composerShown
    ? COMPOSER_MODE_BOTTOM_MARGIN_PX
    : VOICE_MODE_BOTTOM_MARGIN_PX
  // The "+" panel and the keyboard share one room under the bar: the bar sits
  // on whichever is taller, so it stays put while one slides out and the
  // other comes in (the panel is the last keyboard's height).
  const actionPanelRoomPx = actionPanelOpen || (composerShown && actionPanelKeyboardReturnPending)
    ? actionPanelHeightPx
    : 0
  const bottomBarLiftPx = Math.max(activeKeyboardInsetPx, actionPanelRoomPx)
  const bottomBarPaddingBottom = `max(calc(env(safe-area-inset-bottom, 0px) + ${bottomBarBottomMarginPx + bottomBarLiftPx}px), ${bottomBarBottomMarginPx + bottomBarLiftPx}px)`
  // iOS reports the keyboard's final height (0) as soon as it starts sliding
  // down, so the bar used to drop at once and the chat jumped to full height
  // while the keyboard was still on screen. Ease the bar down alongside the
  // keyboard instead. Only the closing side animates: when the keyboard opens,
  // iOS already scrolls the focused field into view, and a delayed bar would
  // leave the field under the keyboard.
  const bottomBarKeyboardTransition = (isComposerOpen || actionPanelClosing) && keyboardViewportInsetPx === 0 && !bottomBarSnap
    ? `padding-bottom ${KEYBOARD_CLOSE_EASE}`
    : undefined
  const composerCanSend = composerHasDraft
  // Off for the speak trial, which has no "+" either.
  const voiceMessageButtonShown = voiceMessageAvailable && !trialSpeechLength && !composerHasDraft
  // Hidden by default to avoid exposing account actions in demo/review builds.
  const showAccountMenuItems = showAccountActions && process.env.NEXT_PUBLIC_ENABLE_ACCOUNT_MENU_ACTIONS === 'true'
  const handleSilenceFinalizeLockedInteraction = useCallback(() => {
    const now = Date.now()
    if (now - silenceSliderUpgradeToastLastShownAtRef.current < SILENCE_SLIDER_UPGRADE_TOAST_COOLDOWN_MS) return
    silenceSliderUpgradeToastLastShownAtRef.current = now
    toast(silenceFinalizeLockedMessage)
  }, [silenceFinalizeLockedMessage])

  useEffect(() => {
    if (typeof window === 'undefined') return

    if (!shouldExposeNativeQaBridge({
      search: window.location.search || '',
      isNativeAppRuntime,
      runtimeQaBridgeAuthorized: readNativeQaBridgeAuthority(window),
    })) {
      delete window.__MINGLE_QA__
      return
    }

    window.__MINGLE_QA__ = {
      getLiveDemoSnapshot: () => {
        const headerNode = headerRef.current
        const chatNode = chatRef.current
        const bottomBarNode = bottomBarRef.current
        const menuButtonNode = menuButtonRef.current
        const computedChatStyle = chatNode ? window.getComputedStyle(chatNode) : null
        const headerHeightPx = headerNode ? Math.round(headerNode.getBoundingClientRect().height) : 0
        const bottomBarHeightPx = bottomBarNode ? Math.round(bottomBarNode.getBoundingClientRect().height) : 0
        const chatPaddingTopPx = computedChatStyle ? Math.round(parseFloat(computedChatStyle.paddingTop) || 0) : 0
        const chatPaddingBottomPx = computedChatStyle ? Math.round(parseFloat(computedChatStyle.paddingBottom) || 0) : 0
        const chatClientHeight = chatNode ? Math.round(chatNode.clientHeight) : 0
        const chatScrollHeight = chatNode ? Math.round(chatNode.scrollHeight) : 0
        const chatScrollTop = chatNode ? Math.round(chatNode.scrollTop) : 0
        const bottomDelta = Math.max(0, chatScrollHeight - chatClientHeight - chatScrollTop)
        const micVisualState: LivePhoneDemoQaSnapshot['micVisualState'] = isError && !isAutoReconnecting
          ? 'error'
          : isConnecting || isAutoReconnecting
            ? 'connecting'
            : isReady
              ? 'running'
              : 'idle'

        return {
          routePathname: window.location.pathname,
          documentLanguage: document.documentElement.lang || '',
          uiLocale,
          isNativeAppRuntime,
          isStorageHydrated,
          persistedUtteranceCount,
          menuOpen,
          menuScreen,
          menuButtonLabel: menuButtonNode?.getAttribute('aria-label') || '',
          displayedAdBannerPosition,
          nativeBannerLayoutPosition: nativeBannerLayout?.position ?? null,
          effectiveNativeTopInsetPx,
          effectiveNativeBottomContentInsetPx,
          effectiveNativeBottomBannerInsetPx,
          nativeBottomBarClearancePx: Math.max(0, Math.round(nativeBottomBarClearancePx ?? 0)),
          nativeChatTopSpacerPx,
          nativeChatBottomSpacerPx,
          headerHeightPx,
          bottomBarHeightPx,
          chatPaddingTopPx,
          chatPaddingBottomPx,
          chatClientHeight,
          chatScrollHeight,
          chatScrollTop,
          isAtBottom: bottomDelta <= 8,
          showScrollToBottom,
          isComposerOpen,
          composerTextareaHeightPx,
          utteranceCount: utterances.length,
          micVisualState,
          conversationId: conversationId || null,
          sessionKey: resolveConversationSessionKey(),
        }
      },
      seedPersistedHistory: (count = 48) => {
        hasInitialBottomAnchorRef.current = false
        allowAutoTopPaginationRef.current = false
        replaceConversationHistoryForQa(buildQaSeededUtterances(count))
        return Number.isFinite(count) ? Math.max(1, Math.floor(count)) : 48
      },
      seedScrollPerformanceHistory: () => {
        const seededUtterances = buildQaScrollPerformanceUtterances()
        hasInitialBottomAnchorRef.current = false
        allowAutoTopPaginationRef.current = false
        replaceConversationHistoryForQa(seededUtterances, { loadAll: true })
        return seededUtterances.length
      },
      resetPersistedHistory: () => {
        hasInitialBottomAnchorRef.current = false
        allowAutoTopPaginationRef.current = false
        clearConversationHistory()
      },
      resetUiState: () => {
        hasInitialBottomAnchorRef.current = false
        allowAutoTopPaginationRef.current = false
        clearConversationHistory()
        composerDraftRef.current = ''
        if (composerTextareaRef.current) {
          composerTextareaRef.current.value = ''
          syncComposerTextareaHeight(composerTextareaRef.current)
        }
        setComposerHasDraft(false)
        persistComposerDraft('', composerDraftStorageKey)
        persistedInputModeRef.current = 'voice'
        composerFocusRequestedRef.current = false
        setIsComposerOpen(false)
        setAdBannerPosition('bottom')
        setSessionAdBannerPositionOverride('bottom')
        closeMenuPanel()
        try {
          localStorage.removeItem(LS_KEY_AD_BANNER_POSITION)
          localStorage.setItem(LS_KEY_INPUT_MODE, 'voice')
        } catch {
          // Ignore persistence failures during QA-only state reset.
        }
      },
      getLiveDemoChatScrollHandlerMeasurement: () => {
        const measurementState = scrollHandlerMeasurementRef.current
        return measurementState ? readLivePhoneDemoScrollHandlerMeasurement(measurementState) : null
      },
      resetLiveDemoChatScrollHandlerMeasurement: () => {
        const measurementState = scrollHandlerMeasurementRef.current
        if (!measurementState) return false

        measurementState.samplesMs = []
        measurementState.latestMs = 0
        measurementState.maxMs = 0
        scrollHandlerMeasurementLoggedSampleCountRef.current = 0
        return true
      },
      setMenuOpen: (nextOpen: boolean) => {
        if (nextOpen) {
          pushMenuHistoryEntry(1)
          return
        }
        closeMenuPanel()
      },
      setAdBannerPosition: (nextPosition: LivePhoneDemoAdBannerPosition) => {
        setAdBannerPosition(nextPosition)
        setSessionAdBannerPositionOverride(nextPosition)
        try {
          localStorage.setItem(LS_KEY_AD_BANNER_POSITION, nextPosition)
        } catch {
          // Ignore persistence failures during QA-only state control.
        }
      },
      setComposerOpen: (nextOpen: boolean) => {
        persistedInputModeRef.current = nextOpen ? 'text' : 'voice'
        composerFocusRequestedRef.current = false
        setIsComposerOpen(nextOpen)
        if (!nextOpen) {
          composerTextareaRef.current?.blur()
        }
        try {
          localStorage.setItem(LS_KEY_INPUT_MODE, nextOpen ? 'text' : 'voice')
        } catch {
          // Ignore persistence failures during QA-only state control.
        }
      },
      remountWebView: () => {
        if (!isNativeAppRuntime) return false
        if (conversationId) {
          rememberNativeRemountRestoreConversation(conversationId)
        }
        return postNativeQaCommand({
          type: 'native_remount_webview',
          payload: {
            url: buildNativeRemountRestoreUrl(window.location.href, conversationId),
          },
        } satisfies NativeRemountWebViewCommand)
      },
      setNativeSttStatusForQa: (status: string) => {
        if (!isNativeAppRuntime) return false
        const normalizedStatus = typeof status === 'string' ? status.trim() : ''
        if (!normalizedStatus) return false
        return postNativeQaCommand({
          type: 'native_qa_set_stt_status',
          payload: {
            status: normalizedStatus,
          },
        } satisfies NativeQaSetSttStatusCommand)
      },
      getRecentUtterances: (limit = 10) => {
        const count = Number.isFinite(limit) ? Math.max(1, Math.floor(limit)) : 10
        return utterancesRef.current.slice(-count).map(utterance => ({
          id: utterance.id,
          originalText: utterance.originalText,
          originalLang: utterance.originalLang,
          translations: { ...utterance.translations },
          translationFinalized: { ...(utterance.translationFinalized ?? {}) },
          translationStatus: utterance.translationStatus ?? null,
          createdAtMs: utterance.createdAtMs ?? null,
        }))
      },
      qaInjectAudio: (options: LivePhoneDemoQaAudioInjectionOptions) => {
        if (!isNativeAppRuntime) return false
        return postNativeQaCommand({
          type: 'native_qa_inject_audio',
          payload: {
            ...(typeof options?.fixtureId === 'string' ? { fixtureId: options.fixtureId } : {}),
            ...(typeof options?.url === 'string' ? { url: options.url } : {}),
            ...(typeof options?.base64 === 'string' ? { base64: options.base64 } : {}),
            ...(Number.isFinite(options?.leadingSilenceMs) ? { leadingSilenceMs: options.leadingSilenceMs } : {}),
            ...(Number.isFinite(options?.trailingSilenceMs) ? { trailingSilenceMs: options.trailingSilenceMs } : {}),
          },
        } satisfies NativeQaAudioInjectionCommand)
      },
      qaClearAudioInjection: () => {
        if (!isNativeAppRuntime) return false
        return postNativeQaCommand({ type: 'native_qa_clear_audio_injection' } satisfies NativeQaAudioInjectionCommand)
      },
      getQaAudioInjectionEvents: () => [...(window.__MINGLE_QA_AUDIO_INJECTION_EVENTS__ ?? [])],
    }

    return () => {
      delete window.__MINGLE_QA__
    }
  }, [
    clearConversationHistory,
    closeMenuPanel,
    composerDraftStorageKey,
    syncComposerTextareaHeight,
    composerTextareaHeightPx,
    composerTextareaRef,
    conversationId,
    displayedAdBannerPosition,
    effectiveNativeBottomBannerInsetPx,
    effectiveNativeBottomContentInsetPx,
    effectiveNativeTopInsetPx,
    isAutoReconnecting,
    isComposerOpen,
    isConnecting,
    isError,
    isNativeAppRuntime,
    isReady,
    isStorageHydrated,
    menuOpen,
    menuScreen,
    nativeBannerLayout?.position,
    nativeBottomBarClearancePx,
    nativeChatBottomSpacerPx,
    nativeChatTopSpacerPx,
    persistedUtteranceCount,
    pushMenuHistoryEntry,
    setAdBannerPosition,
    setIsComposerOpen,
    replaceConversationHistoryForQa,
    resolveConversationSessionKey,
    showScrollToBottom,
    uiLocale,
    utterances.length,
  ])

  // Cached transcripts can render without waiting for server-owned notices.
  // Their viewport is anchored by the layout effect before the first paint.
  if (headerMode === 'conversation' && !isStorageHydrated) {
    return (
      <PhoneFrame>
        <div className="flex h-full min-h-0 w-full items-center justify-center bg-white text-slate-400">
          <Loader2 size={24} className="animate-spin" aria-hidden="true" />
        </div>
      </PhoneFrame>
    )
  }

  return (
    <PhoneFrame>
      <PinyinReaderProvider viewerUserId={viewerUserId} uiLocale={uiLocale}>
      <MessageReplyProvider value={replyRoomContext}>
      <VoiceTalkRoomContext.Provider value={voiceTalkRoom}>
      <HashRushRoomContext.Provider value={hashRushRoom}>
      <div
        ref={liveDemoRootRef}
        data-qa="live-demo-root"
        // The call screen of a 1:1 voice talk: see-through bars over the
        // backdrop, and messages that fade out under the face (globals.css).
        data-duo-call={isDuoCall ? 'on' : undefined}
        style={isDuoCall ? ({ '--duo-stage-h': `${voiceRoomStageHeightPx}px` } as CSSProperties) : undefined}
        className="relative flex h-full min-h-0 flex-col overflow-hidden"
      >

        {/* Coins: overlays the top of the message area so the room layout does not shift. */}
        {headerMode === 'conversation' ? (
          <div
            className="absolute inset-x-0 z-30"
            // Never over the player.
            style={{ top: `calc(${54 + watchHeightPx}px + env(safe-area-inset-top, 0px))` }}
          >
            <CoinRoomBanner locale={coinLocale} />
          </div>
        ) : null}

        {watchShown && conversationId ? (
          <WatchTogetherPanel
            key={conversationId}
            uiLocale={uiLocale}
            topOffset="calc(54px + env(safe-area-inset-top, 0px))"
            watch={watchTogether.watch}
            canControl={watchTogether.canControl}
            visible={isVisible}
            hidden={watchHidden}
            onHiddenChange={(next) => setWatchHiddenFor(next ? conversationId : null)}
            sheetOpen={watchSheetFor === conversationId}
            onSheetOpenChange={(next) => setWatchSheetFor(next ? conversationId : null)}
            send={watchTogether.send}
            typing={bottomBarLiftPx > 0}
            inVoiceTalk={voiceTalkState.joined}
            micHearsVideo={voiceTalkState.joined && !voiceTalkListenOnly && !nativeAudioRoute.earphonesConnected}
            onHeightChange={setWatchHeightPx}
          />
        ) : null}

        {/* Group voice talk: slides down from under the top bar while a call is live. */}
        {headerMode === 'conversation' && conversationId && voiceTalkAvailable ? (
          <VoiceTalkPanel
            conversationId={conversationId}
            conversationTitle={shownConversationTitle || undefined}
            uiLocale={uiLocale}
            myLang={voiceTalkLang}
            topOffset={`calc(${54 + watchHeightPx}px + env(safe-area-inset-top, 0px))`}
            tuckedAway={watchOn && !watchHidden && !isDuoCall && bottomBarLiftPx > 0}
            // A voice room: its stage is the screen, the chat runs below it. An open chat room keeps the strip.
            variant={isDuoCall ? 'duo' : isVoiceRoom ? 'room' : 'panel'}
            onHeightChange={setVoiceRoomStageHeightPx}
            onDuoCallClose={onBack}
            onRoomLeft={onBack}
            onLocalSpeakingChange={setDuoSelfSpeaking}
            onAvailabilityChange={handleVoiceTalkAvailability}
                onParticipantsChange={setVoiceTalkParticipants}
            openSignal={voiceTalkOpenSignal}
            onStartPromptCancel={handleVoiceTalkStartPromptCancel}
            screenVisible={isVisible}
            leaveSignal={voiceTalkLeaveSignal}
            listenOnly={voiceTalkListenOnly}
            onListenOnlyChange={handleVoiceTalkListenOnlyChange}
            onListenOnlySync={setVoiceTalkListenOnly}
            interpretOn={voiceTalkInterpretOn}
            onInterpretChange={handleVoiceTalkInterpretChange}
            onListenDefaultOff={handleVoiceTalkListenDefaultOff}
            listenOn={voiceTalkListenOn}
            onListenChange={handleVoiceTalkListenChange}
            onInterpretSync={handleVoiceTalkInterpretSync}
            onCaptions={setVoiceTalkCaptionLines}
            onReadingChange={setVoiceTalkReading}
            earphonesConnected={nativeAudioRoute.earphonesConnected}
            onOpenProfile={handleOpenProfileForBubble}
            onInviteFriends={isDuoCall ? undefined : handleInviteFromVoiceSeat}
            viewerUserId={viewerUserId}
          />
        ) : null}

        {/* Hash Rush, played natively in this room: a layer over the whole room
            under its own thin top bar, kept while lowered, dropped on leaving. */}
        {hashRushGameActive && conversationId ? (
          <HashRushRoomLayer
            key={conversationId}
            open={hashRushGameOpen}
            conversationId={conversationId}
            viewerKey={viewerUserId || 'guest'}
            playerName={(session?.user?.name || '').trim()}
            uiLocale={uiLocale}
            voiceActive={voiceTalkState.connected}
            chat={hashRushGameChat}
            onClose={closeHashRushGame}
            onQuit={quitHashRushGame}
            onOthersHere={(count) => { hashRushOthersHereRef.current = count }}
          />
        ) : null}

        {hashRushPublicRoom && conversationId && !hashRushGameActive ? (
          <HashRushRoomLayer
            key={`public-${hashRushPublicRoom}`}
            open
            conversationId={conversationId}
            publicRoom={hashRushPublicRoom}
            viewerKey={viewerUserId || 'guest'}
            playerName={(session?.user?.name || '').trim()}
            uiLocale={uiLocale}
            voiceActive={voiceTalkState.connected}
            onClose={() => setHashRushPublicRoom(null)}
            onQuit={() => setHashRushPublicRoom(null)}
          />
        ) : null}

        {hashRushRoomEnabled ? (
          <HashRushRoomPrompts
            uiLocale={uiLocale}
            invite={hashRushInvite}
            onConfirm={enterHashRushGame}
            onDecline={() => setDeclinedHashRushSessionId(hashRushLiveSessionId)}
          />
        ) : null}

        {/* Header */}
        <div
          ref={headerRef}
          data-qa="live-demo-header"
          className={`relative z-40 shrink-0 flex items-center justify-between border-b border-gray-100 px-4 ${navSurfaceClassName}`}
          style={{
            paddingTop: "env(safe-area-inset-top, 0px)",
            height: "calc(54px + env(safe-area-inset-top, 0px))",
          }}
        >
          {headerMode === 'conversation' && onBack ? (
            <div className={`relative z-20 flex min-w-0 flex-1 items-center gap-2 ${conversationTitleBadge ? 'pe-1.5' : 'pe-3'}`}>
              <button
                type="button"
                onClick={onBack}
                aria-label={backButtonLabel}
                className={`inline-flex h-[38px] min-w-[40px] shrink-0 items-center justify-center px-1 text-gray-700 transition-colors hover:text-gray-900 active:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${navSurfaceClassName}`}
              >
                <ChevronLeft className="rtl:-scale-x-100" size={24} strokeWidth={2.4} />
              </button>
              <div className={conversationTitleBadge ? 'room-title-row flex min-w-0 flex-1 items-center gap-1.5' : 'min-w-0 flex-1'}>
                <button
                  type="button"
                  onClick={openRenameConversationDialog}
                  disabled={!conversationId || isRenamingConversation || isDuoCall}
                  aria-label={roomManagementCopy.renameButtonLabel}
                  // A name reads in its own direction (an Arabic page cut a Latin
                  // name at its start), on the side the page reads from.
                  dir="auto"
                  className={`user-text-own-direction block truncate text-[0.98rem] font-semibold text-gray-950 outline-none transition-colors hover:text-gray-700 focus-visible:ring-2 focus-visible:ring-amber-300 disabled:cursor-default disabled:opacity-100 ${
                    conversationTitleBadge ? 'min-w-0' : 'w-full'
                  }`}
                >
                  {shownConversationTitle || ''}
                </button>
                {/* The title is a renamable plain string, so the room's account
                    label sits beside it (outside the rename button), never in it. */}
                {conversationTitleBadge ? (
                  <span data-live-demo-title-account-badge className="inline-flex shrink-0 items-center">
                    <ChatAccountBadge kind={conversationTitleBadge} locale={uiLocale} tone="dark" />
                  </span>
                ) : null}
              </div>
            </div>
          ) : (
            <MingleWordmark className="relative z-20" />
          )}
          <div className="relative z-20 flex items-center gap-1">
            {headerAccessory}
            <div className="relative me-1.5">
              <button
                ref={langSelectorButtonRef}
                data-qa={LIVE_DEMO_LANGUAGE_BUTTON_DATA_QA}
                type="button"
                onClick={handleLanguageSelectorButtonPress}
                aria-label={roomManagementCopy.languageSelectorTitle}
                aria-haspopup={LIVE_DEMO_LANGUAGE_TRIGGER_ARIA_HASPOPUP}
                aria-expanded={langSelectorOpen}
                className={LIVE_DEMO_LANGUAGE_TRIGGER_CLASSNAME}
                style={{ backgroundColor: '#ffffff' }}
              >
                {/* Flags overlap (three at most, then +N) so the header keeps room for the title. */}
                <span className="flex items-center">
                  {languageSelectorButtonLanguages.slice(0, HEADER_LANGUAGE_FLAG_LIMIT).map((lang, index) => (
                    <span
                      key={lang}
                      className={`relative text-[1.35rem] ${index > 0 ? '-ms-2' : ''}`}
                      style={index > 0 ? { zIndex: index, filter: 'drop-shadow(-1.5px 0 0 #ffffff)' } : undefined}
                      title={lang.toUpperCase()}
                    >
                      <LanguageFlag language={lang} className="text-[1.35rem] leading-none" />
                    </span>
                  ))}
                  {languageSelectorButtonLanguages.length > HEADER_LANGUAGE_FLAG_LIMIT ? (
                    <span className="ms-0.5 text-[0.72rem] font-semibold tabular-nums text-gray-500">
                      +{languageSelectorButtonLanguages.length - HEADER_LANGUAGE_FLAG_LIMIT}
                    </span>
                  ) : null}
                </span>
                <ChevronDown
                  data-qa={LIVE_DEMO_LANGUAGE_CHEVRON_DATA_QA}
                  size={14}
                  strokeWidth={2.4}
                  className={`shrink-0 text-black transition-transform ${
                    langSelectorOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {langSelectorOpen ? (
                <LanguageSelector
                  isOpen={langSelectorOpen}
                  onClose={() => closeLanguageSelector({ syncHistory: 'back' })}
                  selectedLanguages={selectedLanguages}
                  onToggleLanguage={handleToggleSelectedLanguage}
                  uiLocale={uiLocale}
                  copy={roomManagementCopy}
                  triggerRef={langSelectorButtonRef}
                  conversationId={conversationId}
                  selectedLanguagesAttribution={selectedLanguagesAttribution}
                  viewerSelectedLanguages={ownSelectedLanguages}
                  initialMemberProfiles={initialLanguageSelectorMembers}
                  viewerUserId={viewerUserId}
                  trackingUserId={accountPreferencesTrackingUserId}
                />
              ) : null}
            </div>
            {headerMode === 'conversation' && conversationId && hasOtherParticipants && showMenuButton && !isDuoCall ? (
              <button
                data-qa="live-demo-participants-button"
                type="button"
                onClick={handleParticipantsHeaderPress}
                disabled={isAuthActionPending}
                aria-label={participantsCopy.menuItemLabel}
                title={participantsCopy.menuItemLabel}
                className={`inline-flex h-9 min-w-9 items-center justify-center gap-0.5 rounded-full px-1.5 text-gray-700 transition-colors hover:bg-gray-100 hover:text-gray-950 active:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${navSurfaceClassName}`}
              >
                <Users size={17} strokeWidth={2} aria-hidden="true" />
                {participantCount > 1 ? (
                  <span className="text-[0.78rem] font-semibold tabular-nums">{participantCount}</span>
                ) : null}
              </button>
            ) : null}
            {/* A 1:1 voice talk is one call: no room menu (invite, share, leave). */}
            {showMenuButton && !isDuoCall ? (
              <div className="relative">
                <button
                  ref={menuButtonRef}
                  data-qa="live-demo-menu-button"
                  type="button"
                  onClick={handleMenuButtonPress}
                  disabled={isAuthActionPending}
                  className={resolveLiveDemoMenuTriggerClassName(navSurfaceClassName)}
                  aria-label={menuLabel}
                  aria-haspopup="dialog"
                  aria-expanded={menuOpen}
                >
                  <Menu size={16} strokeWidth={2} />
                </button>
              </div>
            ) : null}
          </div>
        </div>

        <SlideSurface
          open={menuOpen}
          transitionMode={menuScreenTransitionMode}
          onClose={requestMenuBackStep}
          ariaLabel={menuLabel}
          nativeBackPriority={9}
          onRequestClose={handleMenuSurfaceRequestClose}
          backdropClassName={`${LIVE_DEMO_MENU_OVERLAY_CLASSNAME} flex h-full w-full justify-end sm:justify-center`}
          backdropFadeWithSurface={false}
          className={resolveLiveDemoMenuPanelClassName(navSurfaceClassName)}
          style={{ touchAction: 'pan-y' }}
          onBackdropClick={requestCloseMenuPanel}
          stopPropagation
        >
          <div data-qa="live-demo-menu-panel" className="relative h-full overflow-hidden">
                    <motion.section
                      initial={false}
                      animate={{ x: '0%', opacity: 1 }}
                      transition={resolveMenuContentTransition(menuScreenTransitionMode)}
                      aria-hidden={menuScreen !== 'root'}
                      className="absolute inset-0 flex h-full min-w-0 flex-col bg-white"
                      style={{
                        pointerEvents: menuScreen === 'root' ? 'auto' : 'none',
                        zIndex: 1,
                      }}
                    >
                      <LivePhoneDemoPanelHeader
                        title={menuLabel}
                        backLabel={feedbackCopy.closeButtonLabel}
                        onBack={requestMenuBackStep}
                      />

                      <div
                        className={LIVE_DEMO_MENU_SCROLL_CONTAINER_CLASSNAME}
                        style={{
                          paddingBottom: 'max(calc(env(safe-area-inset-bottom) + 16px), 20px)',
                        }}
                      >
                        <div className="px-4 py-4">
                          <div className="space-y-4">
                            {showsCoinBalance(coinWallet) && (
                              <button
                                type="button"
                                onClick={openCoinStore}
                                className="flex w-full items-center justify-between gap-3 rounded-xl px-1 py-1 text-start text-[0.98rem] font-medium text-gray-900 transition-colors hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300"
                              >
                                <span className="min-w-0 flex-1">{getCoinCopy(coinLocale).storeTitle}</span>
                                <span className="flex shrink-0 items-center gap-1.5 text-gray-500">
                                  <HashSeedIcon size={16} />
                                  <span className="tabular-nums">{formatCoinCount(coinWallet.balance, coinLocale)}</span>
                                  <ChevronRight className="rtl:-scale-x-100" size={18} strokeWidth={2.4} />
                                </span>
                              </button>
                            )}
                            {conversationId && isPublicRoom && openRoomInfo?.isPublic ? (
                              <OpenRoomMenuSection
                                locale={uiLocale}
                                info={openRoomInfo}
                                active={menuOpen && menuScreen === 'root'}
                                shareLabel={roomManagementCopy.shareLinkCopyButtonLabel}
                                leaveLabel={leaveConversationCopy.menuItemLabel}
                                onInfoChange={setOpenRoomInfo}
                                onShare={() => {
                                  if (shareUrl) void handleCopyShareLink()
                                  else handleConversationManagementMenuItemPress()
                                }}
                                // Minimize: back to where the room was opened from. A live call or live
                                // speech recognition keeps running there (see the live room bubble).
                                onMinimize={() => {
                                  closeMenuPanel()
                                  onBack?.()
                                }}
                                onLeave={() => setDeleteConversationDialogOpen(true)}
                                onOpenRoom={onOpenOtherRoom}
                              />
                            ) : null}
                            {conversationId ? (
                              <div data-qa="live-demo-menu-people" className="rounded-2xl border border-gray-200 px-3 py-3">
                                <button
                                  type="button"
                                  data-qa="live-demo-menu-people-all"
                                  onClick={handleParticipantsMenuItemPress}
                                  className="flex w-full items-center justify-between gap-3 text-start text-[0.98rem] font-medium text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300"
                                >
                                  <span className="min-w-0 flex-1">{participantsCopy.menuItemLabel}</span>
                                  <span className="flex shrink-0 items-center gap-1 text-gray-500">
                                    <span className="text-[0.9rem] tabular-nums">{initialLanguageSelectorMembers.length}</span>
                                    <ChevronRight className="rtl:-scale-x-100" size={18} strokeWidth={2.4} />
                                  </span>
                                </button>
                                {/* Faces of the people in the room: a tap opens that person's profile (and from there a message). */}
                                <div className="mt-2.5 flex gap-2 overflow-x-auto [scrollbar-width:none]">
                                  {initialLanguageSelectorMembers.slice(0, 12).map((member) => (
                                    <button
                                      key={member.userId}
                                      type="button"
                                      data-qa="live-demo-menu-person"
                                      aria-label={(member.userId === viewerUserId ? member.name : readerNameOf(member.userId, member.name)) || participantsCopy.menuItemLabel}
                                      onClick={() => {
                                        if (member.userId === viewerUserId) return
                                        onOpenProfile?.(member.userId)
                                      }}
                                      className="flex w-12 shrink-0 flex-col items-center gap-1 focus-visible:outline-none"
                                    >
                                      <span className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full bg-gray-100 text-gray-400">
                                        {member.image ? (
                                          // eslint-disable-next-line @next/next/no-img-element
                                          <img src={member.image} alt="" className="h-full w-full object-cover" draggable={false} />
                                        ) : (
                                          <UserRound size={22} strokeWidth={2} aria-hidden="true" />
                                        )}
                                      </span>
                                      <span className="w-full truncate text-center text-[0.7rem] text-gray-600">{(member.userId === viewerUserId ? member.name : readerNameOf(member.userId, member.name)) || ''}</span>
                                    </button>
                                  ))}
                                </div>
                                <div className="mt-3 grid grid-cols-2 gap-2">
                                  <button
                                    type="button"
                                    data-qa="live-demo-menu-invite"
                                    onClick={handleInviteFromMenuRoot}
                                    className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-gray-100 text-[0.88rem] font-semibold text-gray-800 transition-colors active:bg-gray-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300"
                                  >
                                    <UserPlus size={16} strokeWidth={2.2} aria-hidden="true" />
                                    {participantsCopy.inviteButtonLabel}
                                  </button>
                                  <button
                                    type="button"
                                    data-qa="live-demo-menu-share-link"
                                    // With sharing off there is no link yet: its switch is on the room management page.
                                    onClick={() => {
                                      if (shareUrl) void handleCopyShareLink()
                                      else handleConversationManagementMenuItemPress()
                                    }}
                                    className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-gray-100 text-[0.88rem] font-semibold text-gray-800 transition-colors active:bg-gray-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300"
                                  >
                                    <Link2 size={16} strokeWidth={2.2} aria-hidden="true" />
                                    {roomManagementCopy.shareLinkCopyButtonLabel}
                                  </button>
                                </div>
                              </div>
                            ) : null}
                            <div
                              data-qa="live-demo-menu-usage"
                              className="flex w-full items-center justify-between gap-3 px-1 py-1 text-[0.98rem] font-medium text-gray-900"
                            >
                              <span className="min-w-0 flex-1">{roomManagementCopy.usageMenuItemLabel}</span>
                              <span className="flex shrink-0 items-center gap-2 text-sm font-normal tabular-nums text-gray-500">
                                {isUsageLimited ? (
                                  <>
                                    <span className="h-2 w-20 overflow-hidden rounded-full bg-gray-200">
                                      <span
                                        className={`block h-full rounded-full transition-all duration-500 ${usageSec >= 25 ? 'bg-red-400' : 'bg-amber-400'}`}
                                        style={{ width: `${usagePercent}%` }}
                                      />
                                    </span>
                                    <span className={isLimitReached ? 'font-semibold text-red-400' : ''}>
                                      {formatLivePhoneDemoUsageDuration(remainingSec)}
                                    </span>
                                  </>
                                ) : (
                                  <span>{formatLivePhoneDemoUsageDuration(usageSec)}</span>
                                )}
                                <span aria-hidden="true">·</span>
                                <span>{storedMessageCountLabel}</span>
                              </span>
                            </div>
                            {conversationId ? (
                              <button
                                type="button"
                                data-qa="live-demo-menu-message-search"
                                onClick={handleMessageSearchMenuItemPress}
                                className="flex w-full items-center justify-between gap-3 rounded-xl px-1 py-1 text-start text-[0.98rem] font-medium text-gray-900 transition-colors hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300"
                              >
                                <span className="min-w-0 flex-1">{messageSearchCopy(uiLocale).title}</span>
                                <span className="shrink-0 text-gray-500">
                                  <Search size={18} strokeWidth={2.2} aria-hidden="true" />
                                </span>
                              </button>
                            ) : null}
                            <button
                              type="button"
                              data-qa="live-demo-menu-voice-settings"
                              onClick={handleVoiceSettingsMenuItemPress}
                              className="flex w-full items-center justify-between gap-3 rounded-xl px-1 py-1 text-start text-[0.98rem] font-medium text-gray-900 transition-colors hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300"
                            >
                              <span className="min-w-0 flex-1">{voiceSettingsLabel}</span>
                              <span className="shrink-0 text-gray-500">
                                <ChevronRight className="rtl:-scale-x-100" size={18} strokeWidth={2.4} />
                              </span>
                            </button>
                          </div>
                        </div>

                        <div className="px-4 pb-4">
                          <button
                            type="button"
                            onClick={handleConversationManagementMenuItemPress}
                            className="flex w-full items-center justify-between gap-3 rounded-xl px-1 py-3 text-start text-[0.98rem] font-medium text-gray-900 transition-colors hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300"
                          >
                            <span className="min-w-0 flex-1">{roomManagementCopy.menuItemLabel}</span>
                            <span className="shrink-0 text-gray-500">
                              <ChevronRight className="rtl:-scale-x-100" size={18} strokeWidth={2.4} />
                            </span>
                          </button>
                        </div>

                        {conversationId && isHashRushGameConfigured() ? (
                          <div className="px-4 pb-4">
                            <button
                              type="button"
                              data-qa="live-demo-hash-rush-menu-item"
                              // One item; its page holds the game, the computer link,
                              // the rankings and how to play.
                              onClick={handleHashRushPageOpen}
                              className="flex w-full items-center justify-between gap-3 rounded-xl px-1 py-3 text-start text-[0.98rem] font-medium text-gray-900 transition-colors hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300"
                            >
                              <span className="min-w-0 flex-1">{hashRushInviteCopy(uiLocale).menuItem}</span>
                              <span className="shrink-0 text-gray-500">
                                <ChevronRight className="rtl:-scale-x-100" size={18} strokeWidth={2.4} />
                              </span>
                            </button>
                          </div>
                        ) : null}

                        {isNativeIosPipAvailable && headerMode === 'conversation' && conversationId ? (
                          <div className="px-4 pb-4">
                            <button
                              type="button"
                              data-qa="live-demo-picture-in-picture-menu-item"
                              onClick={handlePipMenuItemPress}
                              className="flex w-full items-center justify-between gap-3 rounded-xl px-1 py-3 text-start text-[0.98rem] font-medium text-gray-900 transition-colors hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300"
                            >
                              <span className="min-w-0 flex-1">{roomManagementCopy.pictureInPictureButtonLabel}</span>
                              <span className="shrink-0 text-gray-500">
                                <PictureInPicture2 size={18} strokeWidth={2} />
                              </span>
                            </button>
                          </div>
                        ) : null}

                        {conversationId ? (
                          <div className="px-4 pb-4">
                            <button
                              type="button"
                              onClick={() => { void handleExportConversationMenuItemPress() }}
                              disabled={isExportingConversation}
                              aria-busy={isExportingConversation}
                              className="flex w-full items-center justify-between gap-3 rounded-xl px-1 py-3 text-start text-[0.98rem] font-medium text-gray-900 transition-colors hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300 disabled:opacity-60"
                            >
                              <span className="min-w-0 flex-1">{conversationExportCopy.menuLabel}</span>
                              <span className="shrink-0 text-gray-500">
                                {isExportingConversation
                                  ? <Loader2 size={18} strokeWidth={2.4} className="animate-spin" />
                                  : <Share size={18} strokeWidth={2.2} />}
                              </span>
                            </button>
                          </div>
                        ) : null}

                        <div className="px-4 pb-4">
                          <button
                            type="button"
                            onClick={handleFeedbackMenuItemPress}
                            className="flex w-full items-center justify-between gap-3 rounded-xl px-1 py-3 text-start text-[0.98rem] font-medium text-gray-900 transition-colors hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300"
                          >
                            <span className="min-w-0 flex-1">{feedbackCopy.feedbackMenuItemLabel}</span>
                            <span className="shrink-0 text-gray-500">
                              <ChevronRight className="rtl:-scale-x-100" size={18} strokeWidth={2.4} />
                            </span>
                          </button>
                        </div>

                        {isNativeAppRuntime && (
                          <div className="px-4 py-4">
                            <NativeAppUpdateCard
                              {...nativeAppUpdateCardContent}
                              onUpdate={handleNativeAppUpdatePress}
                            />
                          </div>
                        )}

                        {shouldShowDebugWebViewRemountMenuItem && (
                          <div className="px-4 pt-0 pb-4">
                            <button
                              type="button"
                              onClick={handleDebugWebViewRemountMenuItemPress}
                              className="flex w-full items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-white to-orange-50 px-3.5 py-3 text-start transition duration-200 hover:border-amber-300 hover:shadow-[0_10px_24px_rgba(245,158,11,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/80"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="text-[0.94rem] font-semibold text-gray-900">
                                  {DEBUG_WEBVIEW_REMOUNT_MENU_LABEL}
                                </div>
                                <div className="mt-0.5 text-[0.78rem] text-amber-700">
                                  Local and dev only
                                </div>
                              </div>
                              <span className="shrink-0 text-amber-600">
                                <ChevronRight className="rtl:-scale-x-100" size={18} strokeWidth={2.4} />
                              </span>
                            </button>
                          </div>
                        )}
                      </div>

                    </motion.section>

                    <SlideSurface
                      open={menuOpen && menuScreen !== 'root'}
                      transitionMode={menuScreenTransitionMode}
                      onClose={requestMenuBackStep}
                      onRequestClose={handleMenuSurfaceRequestClose}
                      ariaLabel={menuLabel}
                      nativeBackPriority={20}
                      className="absolute inset-0 z-[60] flex h-full min-w-0 w-full flex-col overflow-hidden bg-white will-change-transform"
                      style={{ touchAction: 'pan-y' }}
                      stopPropagation
                    >
                      <div className="relative h-full overflow-hidden">
                    {/* Interpreting and voice settings: what used to fill the first screen of the menu. */}
                    <motion.section
                      initial={false}
                      animate={menuContentScreen === 'voice-settings' ? { x: '0%', opacity: 1 } : { x: '8%', opacity: 0 }}
                      transition={resolveMenuContentTransition(menuScreenTransitionMode)}
                      aria-hidden={menuContentScreen !== 'voice-settings'}
                      data-qa="live-demo-voice-settings-page"
                      className="absolute inset-0 flex h-full min-w-0 flex-col bg-white"
                      style={{
                        pointerEvents: menuContentScreen === 'voice-settings' ? 'auto' : 'none',
                        zIndex: menuContentScreen === 'voice-settings'
                          ? 3
                          : (menuScreen === 'root' && menuScreenDirection === 'back' ? 3 : 1),
                      }}
                    >
                      <LivePhoneDemoPanelHeader
                        title={voiceSettingsLabel}
                        backLabel={roomManagementCopy.backButtonLabel}
                        onBack={requestMenuBackStep}
                      />
                      <div
                        className={LIVE_DEMO_MENU_SCROLL_CONTAINER_CLASSNAME}
                        style={{ paddingBottom: 'max(calc(env(safe-area-inset-bottom) + 16px), 20px)' }}
                      >
                        <div className="px-4 py-4">
                          <div className="space-y-4">
                            {conversationId && (
                              <button
                                type="button"
                                onClick={handleDefaultDisplayLanguageMenuItemPress}
                                className="flex w-full items-center justify-between gap-3 rounded-xl px-1 py-1 text-start text-[0.98rem] font-medium text-gray-900 transition-colors hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300"
                              >
                                <span className="min-w-0 flex-1">{defaultDisplayLanguageCopy.menuItemLabel}</span>
                                <span className="flex shrink-0 items-center gap-2 text-gray-500">
                                  <LanguageFlag
                                    language={resolvedDefaultDisplayLanguage || ''}
                                    className="text-[0.9rem] leading-none"
                                  />
                                  <ChevronRight className="rtl:-scale-x-100" size={18} strokeWidth={2.4} />
                                </span>
                              </button>
                            )}
                            <EarphoneMicrophoneSettingControl
                              copy={earphoneModeBaseCopy}
                              renderRow={({ valueLabel, open }) => (
                                <button
                                  type="button"
                                  data-qa="live-demo-menu-earphone-microphone"
                                  onClick={open}
                                  className="flex w-full items-center justify-between gap-3 rounded-xl px-1 py-1 text-start text-[0.98rem] font-medium text-gray-900 transition-colors hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300"
                                >
                                  <span className="min-w-0 flex-1">{earphoneModeBaseCopy.microphoneMenuLabel}</span>
                                  <span className="flex shrink-0 items-center gap-1.5 text-gray-500">
                                    <span className="text-[0.9rem]">{valueLabel}</span>
                                    <ChevronRight className="rtl:-scale-x-100" size={18} strokeWidth={2.4} />
                                  </span>
                                </button>
                              )}
                            />

                            <div className="block">
                              <div className="mb-1 flex items-start justify-between gap-3 text-[0.8125rem] leading-[1.05] text-gray-700">
                                <span className="min-w-0 flex-1 ps-1 pt-2 text-[0.98rem] font-medium text-gray-900">{textSizeLabel}</span>
                                <div ref={textSizeDropdownRef} className="relative flex h-12 max-w-[68%] shrink-0 items-center">
                                  <button
                                    ref={textSizeButtonRef}
                                    type="button"
                                    onClick={() => {
                                      setTranslationModelMenuOpen(false)
                                      setTtsModelMenuOpen(false)
                                      setBubbleDisplayModeMenuOpen(false)
                                      setTextSizeMenuOpen((open) => !open)
                                    }}
                                    aria-label={textSizeLabel}
                                    aria-haspopup="listbox"
                                    aria-expanded={textSizeMenuOpen}
                                    aria-controls={textSizeListboxId}
                                    className="group flex h-full min-w-[180px] items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/80"
                                  >
                                    <div className="flex h-full w-full items-center rounded-2xl border border-gray-200 bg-white px-3.5 py-2 shadow-sm transition duration-200 group-hover:border-gray-300 group-hover:shadow-[0_10px_24px_rgba(15,23,42,0.08)]">
                                      <p
                                        style={{ lineHeight: LIVE_CHAT_BUBBLE_TEXT_LINE_HEIGHT }}
                                        className={`${chatBubbleTextClassName} min-w-0 flex-1 truncate font-normal text-gray-900`}
                                      >
                                        <span className="me-1.5 inline-flex items-center gap-1 whitespace-nowrap align-middle rounded-full px-1 py-0.5 text-gray-400">
                                          <LanguageFlag language={textSizePreviewLanguage} className="text-base leading-none" />
                                          <span className="text-[11px] font-semibold uppercase leading-none">
                                            {textSizePreviewBadgeLabel}
                                          </span>
                                        </span>
                                        <span className="align-middle">{textSizePreviewLabel}</span>
                                      </p>
                                      <span className="ms-2 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-gray-400 transition-colors duration-200 group-hover:text-amber-600">
                                        <ChevronDown
                                          size={14}
                                          strokeWidth={2.3}
                                          className={`transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                            textSizeMenuOpen ? 'rotate-180' : 'rotate-0'
                                          }`}
                                        />
                                      </span>
                                    </div>
                                  </button>
                                  <AnimatePresence initial={false}>
                                    {textSizeMenuOpen && (
                                      <motion.div
                                        initial={{ opacity: 0, y: -8, scale: 0.98 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={{ opacity: 0, y: -6, scale: 0.985 }}
                                        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                                        className="absolute end-0 top-[calc(100%+0.6rem)] z-30 w-[220px] overflow-hidden rounded-[1.35rem] border border-gray-200/90 bg-white/95 shadow-[0_22px_48px_rgba(15,23,42,0.16)] backdrop-blur-sm"
                                      >
                                        <motion.div
                                          initial={{ opacity: 0, height: 0 }}
                                          animate={{ opacity: 1, height: 'auto' }}
                                          exit={{ opacity: 0, height: 0 }}
                                          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                                          className="overflow-hidden"
                                        >
                                          <div
                                            id={textSizeListboxId}
                                            role="listbox"
                                            aria-label={textSizeLabel}
                                            className="space-y-1.5 p-2.5"
                                          >
                                            {TEXT_SIZE_LEVEL_OPTIONS.map((option) => {
                                              const isSelected = option === textSizeLevel
                                              const optionTextClassName = TEXT_SIZE_CLASS_BY_LEVEL[option] || TEXT_SIZE_CLASS_BY_LEVEL[DEFAULT_TEXT_SIZE_LEVEL]

                                              return (
                                                <button
                                                  key={option}
                                                  type="button"
                                                  role="option"
                                                  aria-selected={isSelected}
                                                  onClick={() => handleTextSizeLevelSelect(option)}
                                                  className={`group flex w-full items-center gap-3 rounded-[1rem] px-3 py-3 text-start transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/80 ${
                                                    isSelected
                                                      ? 'bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 text-gray-950 shadow-[inset_0_0_0_1px_rgba(251,191,36,0.35)]'
                                                      : 'bg-white text-gray-800 hover:bg-gray-50'
                                                  }`}
                                                >
                                                  <div className="min-w-0 flex-1">
                                                    <p
                                                      style={{ lineHeight: LIVE_CHAT_BUBBLE_TEXT_LINE_HEIGHT }}
                                                      className={`${optionTextClassName} truncate font-normal text-gray-900`}
                                                    >
                                                      <span className="me-1.5 inline-flex items-center gap-1 whitespace-nowrap align-middle rounded-full px-1 py-0.5 text-gray-400">
                                                        <LanguageFlag language={textSizePreviewLanguage} className="text-base leading-none" />
                                                        <span className="text-[11px] font-semibold uppercase leading-none">
                                                          {textSizePreviewBadgeLabel}
                                                        </span>
                                                      </span>
                                                      <span className="align-middle">{`Level ${option}`}</span>
                                                    </p>
                                                  </div>
                                                  <span
                                                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-all duration-200 ${
                                                      isSelected
                                                        ? 'scale-100 bg-amber-500 text-white shadow-[0_6px_14px_rgba(245,158,11,0.28)]'
                                                        : 'scale-95 bg-gray-100 text-transparent group-hover:bg-amber-100 group-hover:text-amber-500'
                                                    }`}
                                                  >
                                                    <Check size={14} strokeWidth={2.6} />
                                                  </span>
                                                </button>
                                              )
                                            })}
                                          </div>
                                        </motion.div>
                                      </motion.div>
                                    )}
                                  </AnimatePresence>
                                </div>
                              </div>
                            </div>

                            <div className="block">
                              {/* Three stops (short, recommended, long) for the two speech
                                  split settings; "More" opens all five levels and the
                                  settings themselves. */}
                              <div className="mb-2 flex items-center justify-between gap-3 ps-1 pt-1.5">
                                <span className="min-w-0 text-[0.98rem] font-medium text-gray-900">{firstRunCopy.lengthMenuLabel}</span>
                                <button
                                  type="button"
                                  data-qa="speech-length-more"
                                  onClick={handleSpeechLengthMorePress}
                                  className="-me-1 inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-1 text-[0.85rem] font-semibold text-gray-500 transition-colors hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300"
                                >
                                  {firstRunCopy.lengthMore}
                                  <ChevronRight className="rtl:-scale-x-100" size={16} strokeWidth={2.4} aria-hidden />
                                </button>
                              </div>
                              <div className="relative">
                                <SpeechLengthScale
                                  copy={firstRunCopy}
                                  selected={simpleSpeechLengthLevel(selectedSpeechLengthLevel)}
                                  disabled={isApplyingSpeechLength}
                                  levels={SPEECH_LENGTH_SIMPLE_LEVELS}
                                  showNumbers={false}
                                  recommended={RECOMMENDED_SPEECH_LENGTH_LEVEL}
                                  onSelect={(level) => { void handleSpeechLengthSelect(level, 'settings') }}
                                />
                                {isSilenceFinalizeSliderLocked && (
                                  <>
                                    <span id={silenceFinalizeLockedDescriptionId} className="sr-only">
                                      {silenceFinalizeLockedMessage}
                                    </span>
                                    <button
                                      type="button"
                                      aria-label={silenceFinalizeLockedButtonLabel}
                                      aria-describedby={silenceFinalizeLockedDescriptionId}
                                      onFocus={handleSilenceFinalizeLockedInteraction}
                                      onClick={handleSilenceFinalizeLockedInteraction}
                                      className="absolute inset-0 z-10 cursor-not-allowed rounded-xl bg-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                                    />
                                  </>
                                )}
                              </div>
                            </div>

                            {TRANSLATION_MODEL_OPTIONS.length > 1 && (
                            <div className="block">
                              <div className="mb-1 flex items-start justify-between gap-3 text-[0.8125rem] leading-[1.05] text-gray-700">
                                <span className="min-w-0 flex-1 ps-1 pt-1.5 text-[0.98rem] font-medium text-gray-900">{translationModelLabel}</span>
                                <div ref={translationModelDropdownRef} className="relative flex h-10 min-w-[236px] max-w-[72%] shrink-0 items-center">
                                  <button
                                    ref={translationModelButtonRef}
                                    type="button"
                                    onClick={() => {
                                      setTextSizeMenuOpen(false)
                                      setBubbleDisplayModeMenuOpen(false)
                                      setTtsModelMenuOpen(false)
                                      setTranslationModelMenuOpen((open) => !open)
                                    }}
                                    aria-label={translationModelLabel}
                                    aria-haspopup="listbox"
                                    aria-expanded={translationModelMenuOpen}
                                    aria-controls={translationModelListboxId}
                                    className="group relative flex h-full w-full items-center overflow-hidden rounded-[1.35rem] border border-[#E5E7EB] bg-gradient-to-r from-white via-white to-[#F8FAFC] px-3.5 text-start shadow-[0_10px_24px_rgba(15,23,42,0.06)] transition duration-200 hover:border-[#D1D5DB] hover:shadow-[0_14px_30px_rgba(15,23,42,0.10)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/80"
                                  >
                                    <div className="min-w-0 flex-1 text-center">
                                      <div className="truncate text-[0.95rem] font-semibold text-gray-900">
                                        {selectedTranslationModelOption.label}
                                      </div>
                                    </div>
                                    <span
                                      className={`ms-2 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors duration-200 ${
                                        translationModelMenuOpen
                                          ? 'bg-transparent text-amber-700'
                                          : 'bg-transparent text-gray-500 group-hover:text-amber-600'
                                      }`}
                                    >
                                      <ChevronDown
                                        size={16}
                                        strokeWidth={2.3}
                                        className={`transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                          translationModelMenuOpen ? 'rotate-180' : 'rotate-0'
                                        }`}
                                      />
                                    </span>
                                  </button>
                                  <AnimatePresence initial={false}>
                                    {translationModelMenuOpen && (
                                      <motion.div
                                        initial={{ opacity: 0, y: -8, scale: 0.98 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={{ opacity: 0, y: -6, scale: 0.985 }}
                                        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                                        className="absolute end-0 top-[calc(100%+0.6rem)] z-30 w-[272px] max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-[1.35rem] border border-gray-200/90 bg-white/95 shadow-[0_22px_48px_rgba(15,23,42,0.16)] backdrop-blur-sm"
                                      >
                                        <motion.div
                                          initial={{ opacity: 0, height: 0 }}
                                          animate={{ opacity: 1, height: 'auto' }}
                                          exit={{ opacity: 0, height: 0 }}
                                          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                                          className="overflow-hidden"
                                        >
                                          <div
                                            id={translationModelListboxId}
                                            role="listbox"
                                            aria-label={translationModelLabel}
                                            className="space-y-1.5 p-2.5"
                                          >
                                            {TRANSLATION_MODEL_OPTIONS.map((option) => {
                                              const isSelected = option.value === translationModel

                                              return (
                                                <button
                                                  key={option.value}
                                                  type="button"
                                                  role="option"
                                                  aria-selected={isSelected}
                                                  onClick={() => handleTranslationModelSelect(option.value)}
                                                  className={`group flex w-full items-center gap-3 rounded-[1rem] px-3 py-3 text-start transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/80 ${
                                                    isSelected
                                                      ? 'bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 text-gray-950 shadow-[inset_0_0_0_1px_rgba(251,191,36,0.35)]'
                                                      : 'bg-white text-gray-800 hover:bg-gray-50'
                                                  }`}
                                                >
                                                  <div className="min-w-0 flex flex-1 items-center justify-center gap-2.5 text-center">
                                                    <span className="truncate text-[0.94rem] font-semibold">
                                                      {option.label}
                                                    </span>
                                                    {option.badge ? (
                                                      <TranslationModelBadgeChip badge={option.badge} />
                                                    ) : null}
                                                  </div>
                                                  <span
                                                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-all duration-200 ${
                                                      isSelected
                                                        ? 'scale-100 bg-amber-500 text-white shadow-[0_6px_14px_rgba(245,158,11,0.28)]'
                                                        : 'scale-95 bg-gray-100 text-transparent group-hover:bg-amber-100 group-hover:text-amber-500'
                                                    }`}
                                                  >
                                                    <Check size={14} strokeWidth={2.6} />
                                                  </span>
                                                </button>
                                              )
                                            })}
                                          </div>
                                        </motion.div>
                                      </motion.div>
                                    )}
                                  </AnimatePresence>
                                </div>
                              </div>
                            </div>
                            )}

                            <div className="block">
                              <div className="mb-1 flex items-start justify-between gap-3 text-[0.8125rem] leading-[1.05] text-gray-700">
                                <span className="min-w-0 flex-1 ps-1 pt-1.5 text-[0.98rem] font-medium text-gray-900">{ttsModelLabel}</span>
                                <div ref={ttsModelDropdownRef} className="relative flex h-10 min-w-[236px] max-w-[72%] shrink-0 items-center">
                                  <button
                                    ref={ttsModelButtonRef}
                                    type="button"
                                    onClick={() => {
                                      setTextSizeMenuOpen(false)
                                      setTranslationModelMenuOpen(false)
                                      setBubbleDisplayModeMenuOpen(false)
                                      setTtsModelMenuOpen((open) => !open)
                                    }}
                                    aria-label={ttsModelLabel}
                                    aria-haspopup="listbox"
                                    aria-expanded={ttsModelMenuOpen}
                                    aria-controls={ttsModelListboxId}
                                    className="group relative flex h-full w-full items-center overflow-hidden rounded-[1.35rem] border border-[#E5E7EB] bg-gradient-to-r from-white via-white to-[#F8FAFC] px-3.5 text-start shadow-[0_10px_24px_rgba(15,23,42,0.06)] transition duration-200 hover:border-[#D1D5DB] hover:shadow-[0_14px_30px_rgba(15,23,42,0.10)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/80"
                                  >
                                    <div className="min-w-0 flex-1 text-center">
                                      <div className="truncate text-[0.95rem] font-semibold text-gray-900">
                                        {selectedTtsModelOption.label}
                                      </div>
                                    </div>
                                    <span
                                      className={`ms-2 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors duration-200 ${
                                        ttsModelMenuOpen
                                          ? 'bg-transparent text-amber-700'
                                          : 'bg-transparent text-gray-500 group-hover:text-amber-600'
                                      }`}
                                    >
                                      <ChevronDown
                                        size={16}
                                        strokeWidth={2.3}
                                        className={`transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                          ttsModelMenuOpen ? 'rotate-180' : 'rotate-0'
                                        }`}
                                      />
                                    </span>
                                  </button>
                                  <AnimatePresence initial={false}>
                                    {ttsModelMenuOpen && (
                                      <motion.div
                                        initial={{ opacity: 0, y: -8, scale: 0.98 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={{ opacity: 0, y: -6, scale: 0.985 }}
                                        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                                        className="absolute end-0 top-[calc(100%+0.6rem)] z-30 w-[272px] max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-[1.35rem] border border-gray-200/90 bg-white/95 shadow-[0_22px_48px_rgba(15,23,42,0.16)] backdrop-blur-sm"
                                      >
                                        <motion.div
                                          initial={{ opacity: 0, height: 0 }}
                                          animate={{ opacity: 1, height: 'auto' }}
                                          exit={{ opacity: 0, height: 0 }}
                                          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                                          className="overflow-hidden"
                                        >
                                          <div
                                            id={ttsModelListboxId}
                                            role="listbox"
                                            aria-label={ttsModelLabel}
                                            className="space-y-1.5 p-2.5"
                                          >
                                            {TTS_MODEL_OPTIONS.map((option) => {
                                              const isSelected = option.value === effectiveTtsModel

                                              return (
                                                <button
                                                  key={option.value}
                                                  type="button"
                                                  role="option"
                                                  aria-selected={isSelected}
                                                  onClick={() => handleTtsModelSelect(option.value)}
                                                  className={`group flex w-full items-center gap-3 rounded-[1rem] px-3 py-3 text-start transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/80 ${
                                                    isSelected
                                                      ? 'bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 text-gray-950 shadow-[inset_0_0_0_1px_rgba(251,191,36,0.35)]'
                                                      : 'bg-white text-gray-800 hover:bg-gray-50'
                                                  }`}
                                                >
                                                  <div className="min-w-0 flex flex-1 items-center justify-center gap-2.5 text-center">
                                                    <span className="truncate text-[0.94rem] font-semibold">
                                                      {option.label}
                                                    </span>
                                                  </div>
                                                  <span
                                                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-all duration-200 ${
                                                      isSelected
                                                        ? 'scale-100 bg-amber-500 text-white shadow-[0_6px_14px_rgba(245,158,11,0.28)]'
                                                        : 'scale-95 bg-gray-100 text-transparent group-hover:bg-amber-100 group-hover:text-amber-500'
                                                    }`}
                                                  >
                                                    <Check size={14} strokeWidth={2.6} />
                                                  </span>
                                                </button>
                                              )
                                            })}
                                          </div>
                                        </motion.div>
                                      </motion.div>
                                    )}
                                  </AnimatePresence>
                                </div>
                              </div>
                            </div>

                            <div className="block">
                              <div className="mb-1 flex items-start justify-between gap-3 text-[0.8125rem] leading-[1.05] text-gray-700">
                                <span className="min-w-0 flex-1 ps-1 pt-1.5 text-[0.98rem] font-medium text-gray-900">{bubbleDisplayCopy.displayModeLabel}</span>
                                <div ref={bubbleDisplayModeDropdownRef} className="relative flex h-10 min-w-[236px] max-w-[72%] shrink-0 items-center">
                                  <button
                                    ref={bubbleDisplayModeButtonRef}
                                    data-qa="live-demo-bubble-display-mode"
                                    type="button"
                                    onClick={() => {
                                      setTextSizeMenuOpen(false)
                                      setTranslationModelMenuOpen(false)
                                      setTtsModelMenuOpen(false)
                                      setBubbleDisplayModeMenuOpen((open) => !open)
                                    }}
                                    aria-label={bubbleDisplayCopy.displayModeLabel}
                                    aria-haspopup="listbox"
                                    aria-expanded={bubbleDisplayModeMenuOpen}
                                    aria-controls={bubbleDisplayModeListboxId}
                                    className="group relative flex h-full w-full items-center overflow-hidden rounded-[1.35rem] border border-[#E5E7EB] bg-gradient-to-r from-white via-white to-[#F8FAFC] px-3.5 text-start shadow-[0_10px_24px_rgba(15,23,42,0.06)] transition duration-200 hover:border-[#D1D5DB] hover:shadow-[0_14px_30px_rgba(15,23,42,0.10)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/80"
                                  >
                                    <div className="min-w-0 flex-1 text-center">
                                      <div className="truncate text-[0.95rem] font-semibold text-gray-900">
                                        {bubbleDisplayMode === 'expanded'
                                          ? bubbleDisplayCopy.expandedModeLabel
                                          : bubbleDisplayCopy.collapsedModeLabel}
                                      </div>
                                    </div>
                                    <span
                                      className={`ms-2 inline-flex h-6 w-6 shrink-0 items-center justify-center text-gray-500 transition-colors duration-200 group-hover:text-amber-600 ${
                                        bubbleDisplayModeMenuOpen ? 'text-amber-700' : ''
                                      }`}
                                    >
                                      <ChevronDown
                                        size={16}
                                        strokeWidth={2.3}
                                        className={`transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                          bubbleDisplayModeMenuOpen ? 'rotate-180' : 'rotate-0'
                                        }`}
                                      />
                                    </span>
                                  </button>
                                  <AnimatePresence initial={false}>
                                    {bubbleDisplayModeMenuOpen && (
                                      <motion.div
                                        initial={{ opacity: 0, y: -8, scale: 0.98 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={{ opacity: 0, y: -6, scale: 0.985 }}
                                        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                                        className="absolute end-0 top-[calc(100%+0.6rem)] z-30 w-[272px] max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-[1.35rem] border border-gray-200/90 bg-white/95 shadow-[0_22px_48px_rgba(15,23,42,0.16)] backdrop-blur-sm"
                                      >
                                        <motion.div
                                          initial={{ opacity: 0, height: 0 }}
                                          animate={{ opacity: 1, height: 'auto' }}
                                          exit={{ opacity: 0, height: 0 }}
                                          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                                          className="overflow-hidden"
                                        >
                                          <div
                                            id={bubbleDisplayModeListboxId}
                                            role="listbox"
                                            aria-label={bubbleDisplayCopy.displayModeLabel}
                                            className="space-y-1.5 p-2.5"
                                          >
                                            {([
                                              { value: 'expanded' as const, label: bubbleDisplayCopy.expandedModeLabel },
                                              { value: 'collapsed' as const, label: bubbleDisplayCopy.collapsedModeLabel },
                                            ]).map((option) => {
                                              const isSelected = option.value === bubbleDisplayMode

                                              return (
                                                <button
                                                  key={option.value}
                                                  type="button"
                                                  role="option"
                                                  aria-selected={isSelected}
                                                  onClick={() => handleBubbleDisplayModeSelect(option.value)}
                                                  className={`group flex w-full items-center gap-3 rounded-[1rem] px-3 py-3 text-start transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/80 ${
                                                    isSelected
                                                      ? 'bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 text-gray-950 shadow-[inset_0_0_0_1px_rgba(251,191,36,0.35)]'
                                                      : 'bg-white text-gray-800 hover:bg-gray-50'
                                                  }`}
                                                >
                                                  <span className="min-w-0 flex-1 truncate text-[0.94rem] font-semibold">
                                                    {option.label}
                                                  </span>
                                                  <span
                                                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-all duration-200 ${
                                                      isSelected
                                                        ? 'scale-100 bg-amber-500 text-white shadow-[0_6px_14px_rgba(245,158,11,0.28)]'
                                                        : 'scale-95 bg-gray-100 text-transparent group-hover:bg-amber-100 group-hover:text-amber-500'
                                                    }`}
                                                  >
                                                    <Check size={14} strokeWidth={2.6} />
                                                  </span>
                                                </button>
                                              )
                                            })}
                                          </div>
                                        </motion.div>
                                      </motion.div>
                                    )}
                                  </AnimatePresence>
                                </div>
                              </div>
                            </div>

                          </div>
                        </div>
                      </div>
                    </motion.section>

                    <motion.section
                      initial={false}
                      animate={menuContentScreen === 'feedback' ? { x: '0%', opacity: 1 } : { x: '8%', opacity: 0 }}
                      transition={resolveMenuContentTransition(menuScreenTransitionMode)}
                      aria-hidden={menuContentScreen !== 'feedback'}
                      className="absolute inset-0 flex h-full min-w-0 flex-col bg-white"
                      style={{
                        pointerEvents: menuContentScreen === 'feedback' ? 'auto' : 'none',
                        zIndex: menuContentScreen === 'feedback'
                          ? 3
                          : (menuScreen === 'root' && menuScreenDirection === 'back' ? 3 : 1),
                      }}
                    >
                      <LivePhoneDemoPanelHeader
                        title={feedbackCopy.pageTitle}
                        backLabel={feedbackCopy.backButtonLabel}
                        onBack={requestMenuBackStep}
                      />

                      <div className="shrink-0 border-b border-gray-100 px-4 py-3">
                        <a
                          href={FEEDBACK_INSTAGRAM_CONTACT_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-pink-200 bg-white px-3 py-2.5 text-[0.95rem] font-semibold leading-tight text-gray-900 shadow-sm transition hover:border-pink-300 hover:bg-pink-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-300"
                        >
                          <Instagram size={18} strokeWidth={2.2} aria-hidden="true" />
                          <span className="min-w-0 text-center">{feedbackCopy.instagramContactButtonLabel}</span>
                        </a>
                      </div>

                      <div className="flex shrink-0 border-b border-gray-100 px-4">
                        {([
                          { value: 'compose', label: feedbackCopy.composeTabLabel },
                          { value: 'history', label: feedbackCopy.historyTabLabel },
                        ] satisfies Array<{ value: FeedbackPageTab, label: string }>).map((tab) => {
                          const isSelected = feedbackTab === tab.value

                          return (
                            <button
                              key={tab.value}
                              type="button"
                              onClick={() => setFeedbackTab(tab.value)}
                              className="flex-1 border-b-2 py-3 text-[1.02rem] font-semibold transition"
                              style={{
                                borderBottomColor: isSelected ? '#111827' : 'transparent',
                                color: isSelected ? '#111827' : '#9CA3AF',
                              }}
                            >
                              {tab.label}
                            </button>
                          )
                        })}
                      </div>

                      <div
                        className={LIVE_DEMO_MENU_SCROLL_CONTAINER_CLASSNAME}
                        style={{
                          paddingBottom: 'max(calc(env(safe-area-inset-bottom) + 16px), 20px)',
                        }}
                      >
                        {feedbackTab === 'compose' ? (
                          <div className="px-4 py-4">
                            <div>
                              <form className="space-y-4" onSubmit={handleFeedbackSubmit}>
                                <div className="space-y-2">
                                  <div className="text-[0.9rem] font-semibold text-gray-700">
                                    {feedbackCopy.categoryLabel}
                                  </div>
                                  <div className="grid grid-cols-3 gap-2">
                                    {([
                                      'feedback',
                                      'suggestion',
                                      'inquiry',
                                    ] satisfies LivePhoneDemoFeedbackCategory[]).map((category) => {
                                      const isSelected = feedbackCategory === category

                                      return (
                                        <button
                                          key={category}
                                          type="button"
                                          aria-pressed={isSelected}
                                          disabled={isSubmittingFeedback}
                                          onClick={() => {
                                            clearFeedbackSubmitState()
                                            setFeedbackCategory(category)
                                          }}
                                          className={`rounded-xl border px-2.5 py-2 text-[0.9rem] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300 disabled:cursor-not-allowed disabled:opacity-60 ${
                                            isSelected
                                              ? 'border-gray-900 bg-gray-900 text-white'
                                              : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:text-gray-900'
                                          }`}
                                        >
                                          {feedbackCopy.categoryLabels[category]}
                                        </button>
                                      )
                                    })}
                                  </div>
                                </div>

                                <label className="block space-y-2">
                                  <span className="text-[0.9rem] font-semibold text-gray-700">
                                    {feedbackCopy.messageLabel}
                                  </span>
                                  <textarea
                                    value={feedbackMessage}
                                    rows={4}
                                    disabled={isSubmittingFeedback}
                                    onChange={(event) => {
                                      clearFeedbackSubmitState()
                                      setFeedbackMessage(event.target.value)
                                    }}
                                    placeholder={feedbackCopy.messagePlaceholder}
                                    className="min-h-[108px] w-full resize-none rounded-xl border border-gray-200 bg-white px-3.5 py-3 text-[1.02rem] text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-gray-400 focus:ring-2 focus:ring-gray-200 disabled:cursor-not-allowed disabled:opacity-60"
                                  />
                                </label>

                                <label className="block space-y-2">
                                  <span className="text-[0.9rem] font-semibold text-gray-700">
                                    {feedbackCopy.emailLabel}
                                  </span>
                                  <input
                                    type="email"
                                    value={feedbackEmail}
                                    disabled={isSubmittingFeedback}
                                    onChange={(event) => {
                                      setFeedbackEmailEdited(true)
                                      clearFeedbackSubmitState()
                                      setFeedbackEmail(event.target.value)
                                    }}
                                    placeholder={feedbackCopy.emailPlaceholder}
                                    className="h-11 w-full rounded-xl border border-gray-200 bg-white px-3.5 text-[1.02rem] text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-gray-400 focus:ring-2 focus:ring-gray-200 disabled:cursor-not-allowed disabled:opacity-60"
                                  />
                                </label>

                                <button
                                  type="submit"
                                  disabled={isSubmittingFeedback}
                                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gray-900 px-3 text-[1.02rem] font-semibold text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300 disabled:cursor-not-allowed disabled:bg-slate-300"
                                >
                                  {isSubmittingFeedback ? (
                                    <>
                                      <Loader2 size={15} className="animate-spin" />
                                      <span>{feedbackCopy.sendingButtonLabel}</span>
                                    </>
                                  ) : (
                                    <span>{feedbackCopy.sendButtonLabel}</span>
                                  )}
                                </button>

                                <div aria-live="polite" className="min-h-[1.25rem] text-[0.88rem]">
                                  {feedbackSubmitError ? (
                                    <p className="font-medium text-rose-600">{feedbackSubmitError}</p>
                                  ) : null}
                                  {!feedbackSubmitError && feedbackSubmitSuccess ? (
                                    <p className="font-medium text-emerald-600">{feedbackCopy.successMessage}</p>
                                  ) : null}
                                </div>
                              </form>
                            </div>
                          </div>
                        ) : (
                          <div className="px-4 py-4">
                            <div>
                              <div className="text-[1.02rem] font-semibold text-gray-900">
                                {feedbackCopy.historyTitle}
                              </div>
                              <p className="mt-1 text-[0.92rem] leading-5 text-gray-500">
                                {feedbackCopy.historyDescription}
                              </p>
                            </div>

                            <div className="mt-3 space-y-3">
                              {isFeedbackHistoryLoading ? (
                                <div className="flex items-center gap-2 rounded-2xl border border-sky-100 bg-white/80 px-3 py-3 text-[0.94rem] text-gray-600">
                                  <Loader2 size={14} className="animate-spin text-sky-600" />
                                  <span>{feedbackCopy.historyLoadingLabel}</span>
                                </div>
                              ) : null}

                              {!isFeedbackHistoryLoading && feedbackHistoryError ? (
                                <div className="rounded-2xl border border-rose-100 bg-rose-50 px-3 py-3 text-[0.94rem] font-medium text-rose-600">
                                  {feedbackHistoryError}
                                </div>
                              ) : null}

                              {!isFeedbackHistoryLoading && !feedbackHistoryError && feedbackThreads.length === 0 ? (
                                <div className="rounded-2xl border border-sky-100 bg-white/80 px-3 py-3 text-[0.94rem] text-gray-500">
                                  {feedbackCopy.historyEmptyLabel}
                                </div>
                              ) : null}

                              {!isFeedbackHistoryLoading && !feedbackHistoryError && feedbackThreads.map((thread) => {
                                const hasTeamReply = thread.messages.some((message) => message.authorType === 'team')

                                return (
                                  <div
                                    key={thread.id}
                                    className="rounded-[1.3rem] border border-sky-100 bg-white/85 px-3 py-3 shadow-[0_8px_20px_rgba(14,116,144,0.05)]"
                                  >
                                    <div className="flex items-center justify-between gap-3">
                                      <span className="inline-flex items-center rounded-full bg-sky-50 px-2.5 py-1 text-[0.82rem] font-semibold text-sky-700">
                                        {feedbackCopy.categoryLabels[thread.category]}
                                      </span>
                                      <span className="text-[0.82rem] text-gray-500">
                                        {formatFeedbackTimestamp(thread.createdAt, uiLocale)}
                                      </span>
                                    </div>

                                    {!hasTeamReply ? (
                                      <div className="mt-2 inline-flex items-center rounded-full bg-amber-50 px-2.5 py-1 text-[0.82rem] font-medium text-amber-700">
                                        {feedbackCopy.pendingReplyLabel}
                                      </div>
                                    ) : null}

                                    <div className="mt-3 space-y-2.5">
                                      {thread.messages.map((message, index) => {
                                        const isTeamMessage = message.authorType === 'team'
                                        const authorLabel = isTeamMessage
                                          ? feedbackCopy.teamLabel
                                          : feedbackCopy.meLabel

                                        return (
                                          <div
                                            key={message.id}
                                            className={`rounded-[1.1rem] px-3 py-2.5 ${
                                              isTeamMessage
                                                ? 'border border-emerald-100 bg-emerald-50/70'
                                                : 'border border-sky-100 bg-sky-50/70'
                                            }`}
                                          >
                                            <div className="flex items-center justify-between gap-3">
                                              <span
                                                className={`text-[0.82rem] font-semibold ${
                                                  isTeamMessage ? 'text-emerald-700' : 'text-sky-700'
                                                }`}
                                              >
                                                {authorLabel}
                                              </span>
                                              <span className="text-[0.8rem] text-gray-500">
                                                {formatFeedbackTimestamp(message.createdAt, uiLocale)}
                                              </span>
                                            </div>
                                            <p className="mt-1.5 whitespace-pre-wrap break-words text-[0.98rem] leading-5 text-gray-800">
                                              <LivePhoneDemoFeedbackMessageText message={message.message} />
                                            </p>
                                            {index === 0 && thread.contactEmail ? (
                                              <p className="mt-2 text-[0.8rem] text-gray-500">
                                                {thread.contactEmail}
                                              </p>
                                            ) : null}
                                          </div>
                                        )
                                      })}
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </motion.section>

                    <motion.section
                      initial={false}
                      animate={menuContentScreen === 'conversation-management' ? { x: '0%', opacity: 1 } : { x: '8%', opacity: 0 }}
                      transition={resolveMenuContentTransition(menuScreenTransitionMode)}
                      aria-hidden={menuContentScreen !== 'conversation-management'}
                      className="absolute inset-0 flex h-full min-w-0 flex-col bg-white"
                      style={{
                        pointerEvents: menuContentScreen === 'conversation-management' ? 'auto' : 'none',
                        zIndex: menuContentScreen === 'conversation-management'
                          ? 3
                          : (menuScreen === 'root' && menuScreenDirection === 'back' ? 3 : 1),
                      }}
                    >
                      <LivePhoneDemoPanelHeader
                        title={roomManagementCopy.pageTitle}
                        backLabel={roomManagementCopy.backButtonLabel}
                        onBack={requestMenuBackStep}
                      />

                      <div
                        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
                        style={{
                          paddingBottom: 'max(calc(env(safe-area-inset-bottom) + 16px), 20px)',
                        }}
                      >
                        <div className="px-4 py-4">
                          <button
                            type="button"
                            onClick={openRenameConversationDialog}
                            disabled={!conversationId || isRenamingConversation}
                            className="mb-3 flex w-full items-center justify-between gap-3 rounded-xl px-1 py-3 text-start text-[0.98rem] font-medium text-gray-900 transition-colors hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <span className="min-w-0 flex-1">{roomManagementCopy.renameButtonLabel}</span>
                            <span className="shrink-0 text-gray-500">
                              <ChevronRight className="rtl:-scale-x-100" size={18} strokeWidth={2.4} />
                            </span>
                          </button>

                          {roomCode ? (
                            <div className="mb-3 flex items-center justify-between gap-3 rounded-2xl border border-gray-200 px-3.5 py-3" data-qa="live-demo-room-code">
                              <div className="min-w-0 flex-1">
                                <p className="text-[0.8rem] text-gray-500">{liveRoomCopy.roomNumber}</p>
                                <p className="text-[1.35rem] font-semibold tabular-nums tracking-wide text-gray-900">{formatRoomCode(roomCode)}</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleCopyRoomCode()}
                                className="shrink-0 text-[0.85rem] font-semibold text-amber-600"
                              >
                                {roomManagementCopy.shareLinkCopyButtonLabel}
                              </button>
                            </div>
                          ) : null}

                          {joinRequests.length > 0 ? (
                            <div className="mb-3 rounded-2xl border border-amber-200 bg-amber-50/60 px-3.5 py-3" data-qa="live-demo-join-requests">
                              <p className="pb-2 text-[0.98rem] font-medium text-gray-900">{liveRoomCopy.requestsHeading} · {joinRequests.length}</p>
                              <ul className="space-y-2">
                                {joinRequests.map((request) => (
                                  <li key={request.id} className="flex items-center gap-2.5">
                                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-amber-100 text-[0.8rem] font-bold text-amber-800">
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      {request.image ? <img src={request.image} alt="" className="h-full w-full object-cover" /> : (Array.from((request.name || '?').trim())[0] || '?').toUpperCase()}
                                    </span>
                                    <span className="min-w-0 flex-1 truncate text-[0.92rem] text-gray-900">{request.name || '?'}</span>
                                    <button
                                      type="button"
                                      data-qa="live-demo-join-request-decline"
                                      disabled={decidingJoinRequestId === request.id}
                                      onClick={() => void handleDecideJoinRequest(request.id, false)}
                                      className="shrink-0 rounded-full bg-white px-3 py-1 text-[0.8rem] font-semibold text-gray-600 ring-1 ring-gray-200 disabled:opacity-60"
                                    >
                                      {liveRoomCopy.decline}
                                    </button>
                                    <button
                                      type="button"
                                      data-qa="live-demo-join-request-accept"
                                      disabled={decidingJoinRequestId === request.id}
                                      onClick={() => void handleDecideJoinRequest(request.id, true)}
                                      className="shrink-0 rounded-full bg-amber-500 px-3 py-1 text-[0.8rem] font-semibold text-white disabled:opacity-60"
                                    >
                                      {liveRoomCopy.accept}
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ) : null}

                          {/* Only an open room's host sees this, to close it: a private room never goes public. */}
                          {isPublicRoom && openRoomInfo?.isHost ? (
                            <div className="mb-3 rounded-2xl border border-gray-200 px-3.5 py-3" data-qa="live-demo-public-room">
                              <div className="flex items-center justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                  <p className="text-[0.98rem] font-medium text-gray-900">{liveRoomCopy.publicMenuLabel}</p>
                                  <p className="mt-0.5 text-[0.8rem] leading-5 text-gray-500">{liveRoomCopy.publicHint}</p>
                                </div>
                                <button
                                  type="button"
                                  role="switch"
                                  data-qa="live-demo-public-room-switch"
                                  aria-checked={isPublicRoom}
                                  aria-label={liveRoomCopy.publicMenuLabel}
                                  onClick={() => void handleTogglePublicRoom(!isPublicRoom)}
                                  disabled={!conversationId || isTogglingPublic}
                                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-0 p-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300 disabled:cursor-not-allowed disabled:opacity-60 ${isPublicRoom ? 'bg-emerald-500' : 'bg-gray-300'}`}
                                >
                                  <span
                                    className="absolute start-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform"
                                    style={{ transform: switchKnobTransform(isPublicRoom, uiLocale) }}
                                  />
                                </button>
                              </div>
                            </div>
                          ) : null}

                          <div className="mb-3 rounded-2xl border border-gray-200 px-3.5 py-3">
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <p className="text-[0.98rem] font-medium text-gray-900">{roomManagementCopy.shareToggleLabel}</p>
                                <p className="mt-0.5 text-[0.8rem] leading-5 text-gray-500">{roomManagementCopy.shareToggleDescription}</p>
                              </div>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={shareEnabled}
                                aria-label={roomManagementCopy.shareToggleLabel}
                                onClick={() => void handleToggleShareEnabled(!shareEnabled)}
                                disabled={!conversationId || isTogglingSharing}
                                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-0 p-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300 disabled:cursor-not-allowed disabled:opacity-60 ${shareEnabled ? 'bg-emerald-500' : 'bg-gray-300'}`}
                              >
                                <span
                                  className="absolute start-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform"
                                  style={{ transform: switchKnobTransform(shareEnabled, uiLocale) }}
                                />
                              </button>
                            </div>
                            {shareEnabled && shareUrl ? (
                              <div className="mt-3 flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-2">
                                <span className="min-w-0 flex-1 truncate text-[0.85rem] text-gray-600">{shareUrl}</span>
                                <button
                                  type="button"
                                  onClick={() => void handleRefreshShareLink()}
                                  disabled={isRefreshingShareLink}
                                  aria-label={roomManagementCopy.shareRefreshButtonLabel}
                                  className="shrink-0 text-gray-500 transition-colors hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  <RotateCw size={16} strokeWidth={2.2} className={isRefreshingShareLink ? 'animate-spin' : undefined} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyShareLink()}
                                  className="shrink-0 text-[0.85rem] font-semibold text-amber-600"
                                >
                                  {roomManagementCopy.shareLinkCopyButtonLabel}
                                </button>
                              </div>
                            ) : null}
                          </div>

                          <button
                            type="button"
                            onClick={handleDeleteConversationMenuItemPress}
                            disabled={isDeletingConversation}
                            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/70 px-3.5 py-3 text-start text-[0.98rem] font-medium text-rose-700 transition-colors hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <span className="flex min-w-0 flex-1 items-center gap-2.5">
                              {isMultiMember ? <LogOut size={17} strokeWidth={2.2} /> : <Trash2 size={17} strokeWidth={2.2} />}
                              <span className="min-w-0 flex-1">
                                {isMultiMember ? leaveConversationCopy.menuItemLabel : deleteConversationCopy.menuItemLabel}
                              </span>
                            </span>
                            <span className="shrink-0 text-rose-500">
                              <ChevronRight className="rtl:-scale-x-100" size={18} strokeWidth={2.4} />
                            </span>
                          </button>
                        </div>
                      </div>
                    </motion.section>

                    <motion.section
                      initial={false}
                      animate={menuContentScreen === 'speech-length' ? { x: '0%', opacity: 1 } : { x: '8%', opacity: 0 }}
                      transition={resolveMenuContentTransition(menuScreenTransitionMode)}
                      aria-hidden={menuContentScreen !== 'speech-length'}
                      data-qa="speech-length-page"
                      className="absolute inset-0 flex h-full min-w-0 flex-col bg-white"
                      style={{
                        pointerEvents: menuContentScreen === 'speech-length' ? 'auto' : 'none',
                        zIndex: menuContentScreen === 'speech-length'
                          ? 3
                          : (menuScreen === 'root' && menuScreenDirection === 'back' ? 3 : 1),
                      }}
                    >
                      <LivePhoneDemoPanelHeader
                        title={firstRunCopy.lengthMenuLabel}
                        backLabel={roomManagementCopy.backButtonLabel}
                        onBack={requestMenuBackStep}
                      />
                      <div
                        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
                        style={{ paddingBottom: 'max(calc(env(safe-area-inset-bottom) + 16px), 20px)' }}
                      >
                        <div className="px-4 py-5">
                          <div className="relative">
                            <SpeechLengthScale
                              copy={firstRunCopy}
                              selected={selectedSpeechLengthLevel}
                              disabled={isApplyingSpeechLength}
                              recommended={RECOMMENDED_SPEECH_LENGTH_LEVEL}
                              onSelect={(level) => {
                                setSpeechLengthCustom(false)
                                setSpeechSplitDraft(null)
                                void handleSpeechLengthSelect(level, 'settings')
                              }}
                            />
                            {isSilenceFinalizeSliderLocked && (
                              <button
                                type="button"
                                aria-label={silenceFinalizeLockedButtonLabel}
                                onClick={handleSilenceFinalizeLockedInteraction}
                                className="absolute inset-0 z-10 cursor-not-allowed rounded-xl bg-white/40"
                              />
                            )}
                          </div>

                          <div className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-gray-200 px-3.5 py-3">
                            <div className="min-w-0 flex-1">
                              <p className="text-[0.98rem] font-medium text-gray-900">{firstRunCopy.lengthCustom}</p>
                              <p className="mt-0.5 text-[0.8rem] leading-5 text-gray-500">{firstRunCopy.lengthCustomHint}</p>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              data-qa="speech-length-custom"
                              aria-checked={speechLengthCustom}
                              aria-label={firstRunCopy.lengthCustom}
                              disabled={isApplyingSpeechLength}
                              onClick={() => {
                                if (isSilenceFinalizeSliderLocked) {
                                  handleSilenceFinalizeLockedInteraction()
                                  return
                                }
                                handleSpeechLengthCustomToggle(!speechLengthCustom)
                              }}
                              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-0 p-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300 disabled:cursor-not-allowed disabled:opacity-60 ${speechLengthCustom ? 'bg-amber-500' : 'bg-gray-300'}`}
                            >
                              <span
                                className="absolute start-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform"
                                style={{ transform: switchKnobTransform(speechLengthCustom, uiLocale) }}
                              />
                            </button>
                          </div>

                          {(() => {
                            const locked = !speechLengthCustom || isApplyingSpeechLength
                            const mode = sttSegmentationMode ?? DEFAULT_STT_SEGMENTATION_MODE
                            const step = speechSplitDraft?.step ?? sonioxEndpointTuningStep
                            const silenceMs = speechSplitDraft?.silenceMs ?? sonioxManualFinalizeSilenceMs
                            const commitStep = () => {
                              if (speechSplitDraft?.step !== undefined) void handleCustomSpeechSplitCommit({ sttSegmentationMode: 'end', sonioxEndpointTuningStep: speechSplitDraft.step })
                            }
                            const commitSilence = () => {
                              if (speechSplitDraft?.silenceMs !== undefined) void handleCustomSpeechSplitCommit({ sttSegmentationMode: 'fin', sonioxManualFinalizeSilenceMs: speechSplitDraft.silenceMs })
                            }
                            return (
                              <div data-qa="speech-length-detail" aria-disabled={locked} className={`mt-4 transition-opacity ${locked ? 'opacity-45' : ''}`}>
                                <div className="mb-1 ps-1 text-[0.9rem] font-medium text-gray-700">{sttSegmentationModeLabel}</div>
                                <div role="radiogroup" aria-label={sttSegmentationModeLabel} className="space-y-2">
                                  {([
                                    { value: 'end' as const, label: sttSegmentationModeEndLabel },
                                    { value: 'fin' as const, label: sttSegmentationModeFinLabel },
                                  ]).map((option) => {
                                    const isSelected = mode === option.value
                                    return (
                                      <div
                                        key={option.value}
                                        className={`overflow-hidden rounded-[1.25rem] border transition ${isSelected ? 'border-amber-300 bg-amber-50/60' : 'border-gray-200 bg-gray-50'}`}
                                      >
                                        <button
                                          type="button"
                                          role="radio"
                                          aria-checked={isSelected}
                                          disabled={locked}
                                          onClick={() => void handleCustomSpeechSplitCommit({ sttSegmentationMode: option.value })}
                                          className="flex min-h-11 w-full items-center gap-3 px-3.5 py-2.5 text-start disabled:cursor-not-allowed"
                                        >
                                          <span aria-hidden className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 bg-white ${isSelected ? 'border-amber-500' : 'border-gray-300'}`}>
                                            {isSelected && <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />}
                                          </span>
                                          <span className={`text-[0.9rem] font-semibold leading-tight ${isSelected ? 'text-amber-900' : 'text-gray-500'}`}>{option.label}</span>
                                        </button>
                                        {isSelected && option.value === 'end' && (
                                          <label className="block px-3.5 pb-3">
                                            <span className="flex items-center justify-between gap-3 ps-1 text-[0.9rem] text-gray-800">
                                              <span>{endpointTuningLabel}</span>
                                              <span className="shrink-0 font-semibold tabular-nums">{step + 1}/5</span>
                                            </span>
                                            <span className="mt-1 flex items-center gap-2">
                                              <span className="shrink-0 text-[0.7rem] text-gray-500">{endpointTuningShortLabel}</span>
                                              <input
                                                type="range"
                                                min={0}
                                                max={4}
                                                step={1}
                                                value={step}
                                                disabled={locked}
                                                data-qa="speech-length-endpoint-step"
                                                aria-label={endpointTuningLabel}
                                                onChange={(event) => setSpeechSplitDraft({ step: Number(event.target.value) })}
                                                onPointerUp={commitStep}
                                                onKeyUp={commitStep}
                                                onBlur={commitStep}
                                                className="h-8 min-w-0 flex-1 accent-amber-500 disabled:cursor-not-allowed"
                                              />
                                              <span className="shrink-0 text-[0.7rem] text-gray-500">{endpointTuningLongLabel}</span>
                                            </span>
                                          </label>
                                        )}
                                        {isSelected && option.value === 'fin' && (
                                          <label className="block px-3.5 pb-3">
                                            <span className="flex items-center justify-between gap-3 ps-1 text-[0.9rem] text-gray-800">
                                              <span>{silenceFinalizeLabel}</span>
                                              <span className="shrink-0 font-semibold tabular-nums">{(silenceMs / 1000).toFixed(1)}s</span>
                                            </span>
                                            <input
                                              type="range"
                                              min={MIN_SONIOX_SILENCE_MS}
                                              max={MAX_SONIOX_SILENCE_MS}
                                              step={100}
                                              value={silenceMs}
                                              disabled={locked}
                                              data-qa="speech-length-silence"
                                              aria-label={silenceFinalizeLabel}
                                              onChange={(event) => setSpeechSplitDraft({ silenceMs: Number(event.target.value) })}
                                              onPointerUp={commitSilence}
                                              onKeyUp={commitSilence}
                                              onBlur={commitSilence}
                                              className="mt-1 h-8 w-full accent-amber-500 disabled:cursor-not-allowed"
                                            />
                                          </label>
                                        )}
                                      </div>
                                    )
                                  })}
                                </div>
                              </div>
                            )
                          })()}
                        </div>
                      </div>
                    </motion.section>

                    <motion.section
                      initial={false}
                      animate={menuContentScreen === 'participants' ? { x: '0%', opacity: 1 } : { x: '8%', opacity: 0 }}
                      transition={resolveMenuContentTransition(menuScreenTransitionMode)}
                      aria-hidden={menuContentScreen !== 'participants'}
                      className="absolute inset-0 flex h-full min-w-0 flex-col bg-white"
                      style={{
                        pointerEvents: menuContentScreen === 'participants' ? 'auto' : 'none',
                        zIndex: menuContentScreen === 'participants' ? 4 : 1,
                      }}
                    >
                      <ConversationParticipantsPanel
                        active={menuScreen === 'participants'}
                        uiLocale={uiLocale}
                        pageTitle={participantsCopy.pageTitle}
                        backLabel={roomManagementCopy.backButtonLabel}
                        selfLabel={participantsCopy.selfLabel}
                        loadingLabel={participantsCopy.loadingLabel}
                        errorLabel={participantsCopy.errorLabel}
                        retryLabel={participantsCopy.retryLabel}
                        onOpenProfile={onOpenProfile}
                        onBack={requestMenuBackStep}
                        conversationId={conversationId}
                        initialOtherMembers={initialOtherMembers}
                        inviteButtonLabel={participantsCopy.inviteButtonLabel}
                        onInvite={handleInviteFromParticipantsPanel}
                      />
                    </motion.section>

                    <SlideSurface
                      open={menuOpen && menuScreen === 'invite'}
                      transitionMode={menuScreenTransitionMode}
                      onClose={requestMenuBackStep}
                      onRequestClose={handleMenuSurfaceRequestClose}
                      ariaLabel={participantsCopy.inviteButtonLabel}
                      nativeBackPriority={40}
                      className="absolute inset-0 z-[80] flex h-full min-w-0 w-full flex-col overflow-hidden bg-white"
                      style={{ touchAction: 'pan-y' }}
                      stopPropagation
                    >
                      {conversationId ? (
                        <InviteFriendsScreen
                          active={menuScreen === 'invite'}
                          dictionary={dictionary}
                          locale={resolveAppSupportedLocaleTag(uiLocale) ?? DEFAULT_LOCALE}
                          conversationId={conversationId}
                          onRequestClose={requestMenuBackStep}
                        />
                      ) : null}
                    </SlideSurface>

                    <SlideSurface
                      open={menuOpen && menuScreen === 'message-search'}
                      transitionMode={menuScreenTransitionMode}
                      onClose={requestMenuBackStep}
                      onRequestClose={handleMenuSurfaceRequestClose}
                      ariaLabel={messageSearchCopy(uiLocale).title}
                      nativeBackPriority={40}
                      className="absolute inset-0 z-[80] flex h-full min-w-0 w-full flex-col overflow-hidden bg-white"
                      style={{ touchAction: 'pan-y' }}
                      stopPropagation
                    >
                      {conversationId ? (
                        <MessageSearchPanel
                          active={menuOpen && menuScreen === 'message-search'}
                          conversationId={conversationId}
                          uiLocale={uiLocale}
                          viewerUserId={viewerUserId}
                          backLabel={roomManagementCopy.backButtonLabel}
                          onBack={requestMenuBackStep}
                          onPick={handleMessageSearchPick}
                        />
                      ) : null}
                    </SlideSurface>

                    <SlideSurface
                      open={menuOpen && menuScreen === 'display-language'}
                      onClose={requestMenuBackStep}
                      onRequestClose={handleMenuSurfaceRequestClose}
                      ariaLabel={defaultDisplayLanguageCopy.pageTitle}
                      nativeBackPriority={40}
                      className="absolute inset-0 z-[80] flex h-full min-w-0 w-full flex-col overflow-hidden bg-white"
                      style={{ touchAction: 'pan-y' }}
                      stopPropagation
                    >
                      <LivePhoneDemoPanelHeader
                        title={defaultDisplayLanguageCopy.pageTitle}
                        backLabel={roomManagementCopy.backButtonLabel}
                        onBack={requestMenuBackStep}
                      />

                      <div
                        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
                        style={{
                          paddingBottom: 'max(calc(env(safe-area-inset-bottom) + 16px), 20px)',
                        }}
                      >
                        <div className="space-y-2 px-4 py-4">
                          {normalizedDisplayLanguageOptions.map((language) => (
                            <LanguageRadioOption
                              key={language}
                              language={language}
                              label={getSttLanguageDisplayName(language, uiLocale) || language}
                              selected={resolvedDefaultDisplayLanguage === language}
                              onSelect={handleDefaultDisplayLanguageSelect}
                            />
                          ))}
                        </div>
                      </div>
                    </SlideSurface>

                    {conversationId && isHashRushGameConfigured() ? (
                      <>
                        <SlideSurface
                          open={menuOpen && (menuScreen === 'hash-rush' || menuScreen === 'hash-rush-ranking' || menuScreen === 'hash-rush-howto' || menuScreen === 'hash-rush-rooms')}
                          onClose={requestMenuBackStep}
                          onRequestClose={handleMenuSurfaceRequestClose}
                          ariaLabel={hashRushInviteCopy(uiLocale).pageTitle}
                          nativeBackPriority={30}
                          className="absolute inset-0 z-[70] flex h-full min-w-0 w-full flex-col overflow-hidden bg-white"
                          style={{ touchAction: 'pan-y' }}
                          stopPropagation
                        >
                          <LivePhoneDemoPanelHeader
                            title={hashRushInviteCopy(uiLocale).pageTitle}
                            backLabel={roomManagementCopy.backButtonLabel}
                            onBack={requestMenuBackStep}
                          />
                          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" style={{ paddingBottom: 'max(calc(env(safe-area-inset-bottom) + 16px), 20px)' }}>
                            <HashRushMenuPage
                              uiLocale={uiLocale}
                              game={hashRushRoomGame}
                              playing={hashRushGameActive}
                              viewerUserId={viewerUserId}
                              onEnter={handleHashRushPageEnter}
                              onCopyPcLink={HASH_RUSH_PAGE_URL ? () => void handleCopyHashRushPcLink() : undefined}
                              onOpenRanking={handleHashRushRankingOpen}
                              onOpenRooms={handleHashRushRoomsOpen}
                              onOpenHowTo={handleHashRushHowToOpen}
                            />
                          </div>
                        </SlideSurface>

                        <SlideSurface
                          open={menuOpen && menuScreen === 'hash-rush-ranking'}
                          onClose={requestMenuBackStep}
                          onRequestClose={handleMenuSurfaceRequestClose}
                          ariaLabel={hashRushInviteCopy(uiLocale).ranking}
                          nativeBackPriority={40}
                          className="absolute inset-0 z-[80] flex h-full min-w-0 w-full flex-col overflow-hidden bg-white"
                          style={{ touchAction: 'pan-y' }}
                          stopPropagation
                        >
                          <LivePhoneDemoPanelHeader
                            title={hashRushInviteCopy(uiLocale).ranking}
                            backLabel={roomManagementCopy.backButtonLabel}
                            onBack={requestMenuBackStep}
                          />
                          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" style={{ paddingBottom: 'max(calc(env(safe-area-inset-bottom) + 16px), 20px)' }}>
                            <HashRushRankingPage
                              uiLocale={uiLocale}
                              conversationId={conversationId}
                              viewerUserId={viewerUserId}
                              active={menuOpen && menuScreen === 'hash-rush-ranking'}
                            />
                          </div>
                        </SlideSurface>

                        <SlideSurface
                          open={menuOpen && menuScreen === 'hash-rush-rooms'}
                          onClose={requestMenuBackStep}
                          onRequestClose={handleMenuSurfaceRequestClose}
                          ariaLabel={hashRushInviteCopy(uiLocale).rooms}
                          nativeBackPriority={40}
                          className="absolute inset-0 z-[80] flex h-full min-w-0 w-full flex-col overflow-hidden bg-white"
                          style={{ touchAction: 'pan-y' }}
                          stopPropagation
                        >
                          <LivePhoneDemoPanelHeader
                            title={hashRushInviteCopy(uiLocale).rooms}
                            backLabel={roomManagementCopy.backButtonLabel}
                            onBack={requestMenuBackStep}
                          />
                          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" style={{ paddingBottom: 'max(calc(env(safe-area-inset-bottom) + 16px), 20px)' }}>
                            <HashRushRoomsPage
                              uiLocale={uiLocale}
                              active={menuOpen && menuScreen === 'hash-rush-rooms'}
                              playing={hashRushGameActive}
                              onJoin={handleHashRushPublicJoin}
                            />
                          </div>
                        </SlideSurface>

                        <SlideSurface
                          open={menuOpen && menuScreen === 'hash-rush-howto'}
                          onClose={requestMenuBackStep}
                          onRequestClose={handleMenuSurfaceRequestClose}
                          ariaLabel={hashRushInviteCopy(uiLocale).howTo}
                          nativeBackPriority={40}
                          className="absolute inset-0 z-[80] flex h-full min-w-0 w-full flex-col overflow-hidden bg-white"
                          style={{ touchAction: 'pan-y' }}
                          stopPropagation
                        >
                          <LivePhoneDemoPanelHeader
                            title={hashRushInviteCopy(uiLocale).howTo}
                            backLabel={roomManagementCopy.backButtonLabel}
                            onBack={requestMenuBackStep}
                          />
                          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" style={{ paddingBottom: 'max(calc(env(safe-area-inset-bottom) + 16px), 20px)' }}>
                            <HashRushHowToPage uiLocale={uiLocale} />
                          </div>
                        </SlideSurface>
                      </>
                    ) : null}
                      </div>
                    </SlideSurface>
          </div>
        </SlideSurface>

        <div className="relative flex min-h-0 flex-1 flex-col">
          {conversationId && isPublicRoom && headerMode === 'conversation' && isVisible ? (
            <OpenRoomPeopleStrip conversationId={conversationId} viewerUserId={viewerUserId} locale={uiLocale} onOpenProfile={onOpenProfile} />
          ) : null}
          {/* Chat Area */}
          <div
            data-qa="live-demo-chat-area"
            className="relative min-h-0 flex-1 bg-gray-50/50"
            style={CHAT_SCROLL_SURFACE_STYLE}
          >
            {/* Photo viewers in this list translate the photo's text; it renders no DOM. */}
            <PhotoTranslationProvider
              conversationId={conversationId}
              roomLanguages={normalizedDisplayLanguageOptions}
              defaultLanguage={resolvedDefaultDisplayLanguage}
              uiLocale={uiLocale}
              viewerUserId={viewerUserId}
            >
            <ConversationImageGalleryProvider images={roomImages}>
            <div
              ref={chatRef}
              data-qa="live-demo-chat-scroll"
              data-restore-scroll="conversation-room"
              data-restore-anchor="data-utterance-id"
              data-restore-scroll-default="end"
              onScroll={handleScroll}
              onWheel={markUserScrollIntent}
              onTouchMove={markUserScrollIntent}
              onPointerDown={markUserScrollIntent}
              className="relative min-h-0 h-full overflow-y-auto no-scrollbar py-2.5"
              style={chatViewportStyle}
            >
              {/* The ad banner is hidden while Hash Rush is up, so the strip keeps no room for it. */}
              {nativeChatTopSpacerPx > 0 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none shrink-0"
                  style={{ height: `${nativeChatTopSpacerPx}px` }}
                />
              )}

              {hasOlderUtterances && (
                <button
                  onClick={handleLoadOlder}
                  className="w-full py-2 text-xs text-gray-400 hover:text-gray-500 active:text-gray-600 transition-colors"
                >
                  ···
                </button>
              )}
              {directPeerMember && !hasOlderUtterances && !isDuoCall && (
                <ConversationPeerProfileCard
                  member={directPeerMember}
                  uiLocale={uiLocale}
                  onOpenProfile={handleOpenProfileForBubble}
                />
              )}
              {/* Until the server answers, an empty room is "still loading", not "no messages". */}
              {conversationId && isInitialServerHydrationPending && timelineItems.length === 0 && (
                <div className="flex justify-center py-6 text-gray-300" data-qa="live-demo-chat-loading">
                  <Loader2 size={20} className="animate-spin" aria-hidden="true" />
                </div>
              )}
              {timelineItems.map((item, index) => {
                const previousItem = timelineItems[index - 1]
                const spacingClass = item.kind === 'message' && previousItem?.kind === 'message'
                  ? resolveLivePhoneDemoMessageSpacingClass(previousItem.utterance, item.utterance)
                  : index > 0
                    ? 'mt-1.5'
                    : ''
                const bubbleTtsIndicator = item.kind === 'message'
                  ? bubbleTtsIndicatorsByUtteranceId.get(item.utterance.id)
                  : undefined
                // The unread divider sits above this row, so the run restarts under it.
                const isGroupContinuation = item.kind === 'message'
                  && previousItem?.kind === 'message'
                  && item.utterance.id !== unreadDividerUtteranceId
                  && isLivePhoneDemoMessageGroupContinuation(previousItem.utterance, item.utterance)

                // The call screen of a 1:1 voice talk shows what is said and written, not the
                // room's own notices ("invited", "left") or its date line.
                if (isDuoCall && item.kind !== 'message') return null

                return (
                  <div
                    key={item.kind === 'leave-notice'
                      ? `leave:${item.notice.userId}:${item.notice.leftAtMs}`
                      : item.kind === 'invite-notice'
                        ? `invite:${item.notice.inviteeUserId}:${item.notice.invitedAtMs}`
                        : item.kind === 'voice-talk-notice'
                          ? `voice-talk:${item.notice.id}`
                        : item.kind === 'date-divider'
                          ? `date:${item.dayStartMs}`
                          : `${item.utterance.id}:${displayLanguageSelectionKey}`
                    }
                    className={spacingClass}
                  >
                    {item.kind === 'message' && item.utterance.id === unreadDividerUtteranceId ? (
                      <LivePhoneDemoUnreadDividerRow uiLocale={uiLocale} />
                    ) : null}
                    {item.kind === 'leave-notice' ? (
                      <MemoizedLivePhoneDemoLeaveNoticeRow
                        notice={item.notice}
                        uiLocale={uiLocale}
                        onOpenLeftPerson={item.notice.userId === viewerUserId || isBlockedCounterpart ? undefined : setLeftPerson}
                      />
                    ) : item.kind === 'invite-notice' ? (
                      <MemoizedLivePhoneDemoInviteNoticeRow
                        notice={item.notice}
                        uiLocale={uiLocale}
                        viewerUserId={viewerUserId}
                        onOpenProfile={handleOpenProfileForBubble}
                      />
                    ) : item.kind === 'voice-talk-notice' ? (
                      <MemoizedVoiceTalkNoticeRow
                        notice={item.notice}
                        isMe={item.notice.userId === viewerUserId}
                        uiLocale={uiLocale}
                        onOpenProfile={handleOpenProfileForBubble}
                        onOpenLeftPerson={isVoiceRoom ? setLeftPerson : undefined}
                      />
                    ) : item.kind === 'date-divider' ? (
                      <MemoizedLivePhoneDemoDateDividerRow
                        dayStartMs={item.dayStartMs}
                        uiLocale={uiLocale}
                      />
                    ) : (
                      <MemoizedLivePhoneDemoChatMessageRow
                        utterance={item.utterance}
                        uiLocale={uiLocale}
                        preferredDisplayLanguage={preferredDisplayLanguage}
                        preferredDisplayLanguages={normalizedPreferredDisplayLanguages}
                        defaultDisplayLanguage={resolvedDefaultDisplayLanguage}
                        languageOrder={normalizedDisplayLanguageOptions}
                        hiddenLanguages={othersOnlyLanguages}
                        isDraft={draftUtteranceIds.has(item.utterance.id)}
                        onPlayOriginal={handlePlayOriginalBubbleTts}
                        onPlayTranslation={handlePlayTranslationBubbleTts}
                        bubbleTextClassName={chatBubbleTextClassName}
                        pendingPlaybackKeys={bubbleTtsIndicator?.pendingPlaybackKeys}
                        playingPlaybackKey={bubbleTtsIndicator?.playingPlaybackKey}
                        shouldAnimateEntrance={animatedDisplayUtteranceIds.has(item.utterance.id)}
                        viewerUserId={viewerUserId}
                        onOpenProfile={handleOpenProfileForBubble}
                        bubbleDisplayMode={bubbleDisplayMode}
                        isGroupContinuation={isGroupContinuation}
                      />
                    )}
                  </div>
                )
              })}
              <OutgoingVoiceMessageRows voices={shownOutgoingVoices} locale={uiLocale} onRetry={retryVoiceMessage} onDiscard={discardVoiceMessage} />

            {/* Demo typing animation */}
            {demoTypingLang && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex flex-col gap-1"
              >
                <div
                  style={{ borderStartStartRadius: '1px' }}
                  className="w-fit max-w-[85%] rounded-2xl rounded-ss-sm border border-gray-200 bg-white/80 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p style={{ lineHeight: LIVE_CHAT_BUBBLE_TEXT_LINE_HEIGHT }} className={`${chatBubbleTextClassName} text-gray-600`}>
                      <span className="me-1.5 inline-flex items-center gap-1 whitespace-nowrap align-middle rounded-full px-1 py-0.5 text-gray-500">
                        <LanguageFlag language={demoTypingLang} className="text-base leading-none" />
                        <span className="text-[11px] font-semibold uppercase leading-none">{demoTypingLang}</span>
                      </span>
                      <span className="align-middle">
                        {demoTypingText}
                        <span className="inline-block w-1 h-3 ms-0.5 bg-amber-400 rounded-full align-middle animate-pulse" />
                      </span>
                    </p>
                  </div>
                </div>
                {/* Demo translations - typed in parallel */}
                {Object.entries(demoTypingTranslations).map(([lang, text]) => (
                  <motion.div
                    key={lang}
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                  >
                    <TranslationBubbleRow
                      lang={lang}
                      bubbleClassName="bg-amber-50/80 border border-amber-100"
                      metaClassName="text-amber-500"
                      contentStyle={{ lineHeight: LIVE_CHAT_BUBBLE_TEXT_LINE_HEIGHT }}
                      contentClassName={`${chatBubbleTextClassName} text-gray-500`}
                    >
                      <>
                        {text}
                        <span className="inline-block w-0.5 h-3 ms-0.5 bg-amber-300 rounded-full animate-pulse" />
                      </>
                    </TranslationBubbleRow>
                  </motion.div>
                ))}
              </motion.div>
            )}

            {/* Limit reached state */}
              {isLimitReached && !isActive && (
                <div className="flex flex-col items-center justify-center gap-2 pt-4 text-center text-gray-400">
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-center">
                    <p className="mb-1 text-sm font-semibold text-amber-600">{usageLimitReachedLabel}</p>
                    <p className="text-xs text-amber-500/80">{usageLimitRetryHintLabel}</p>
                  </div>
                </div>
              )}

            {/* Error state */}
              {isError && !trialSpeechLength && (
                <div className="flex min-h-full flex-col items-center justify-center gap-2 text-center text-red-400">
                  <p className="text-sm">{connectionFailedLabel}</p>
                </div>
              )}
              {nativeChatBottomSpacerPx > 0 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none shrink-0"
                  style={{ height: `${nativeChatBottomSpacerPx}px` }}
                />
              )}
            </div>
            </ConversationImageGalleryProvider>
            </PhotoTranslationProvider>

            <AnimatePresence>
              {scrollUiVisible && scrollMetrics.scrollable && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  className="pointer-events-none absolute inset-y-0 end-1 z-20"
                >
                  {scrollDateLabel && (
                    <div
                      className="absolute end-2.5 -translate-y-1/2 whitespace-nowrap rounded-full border border-black/10 bg-white/48 px-3 py-1 text-[11px] font-medium tracking-tight text-black/[0.46] shadow-sm backdrop-blur-[1px]"
                      style={{ top: scrollDateTop }}
                    >
                      {scrollDateLabel}
                    </div>
                  )}
                  <div
                    className="absolute end-0 w-[3px] rounded-full bg-black/28"
                    style={{
                      top: scrollMetrics.thumbTop,
                      height: scrollMetrics.thumbHeight,
                    }}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {/* The strip under Hash Rush is too short for it; a new message brings the strip down anyway. */}
              {showScrollToBottom && (
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.98 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  className="pointer-events-none absolute inset-x-0 z-20 flex justify-center"
                  style={{ bottom: scrollToBottomButtonBottomPx }}
                >
                  <button
                    type="button"
                    // Keeps the composer's focus, so the keyboard stays up (QA 12-12).
                    onPointerDown={(event) => event.preventDefault()}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={handleScrollToBottom}
                    className="pointer-events-auto inline-flex items-center justify-center rounded-full border border-black/10 bg-white text-black shadow-[0_4px_12px_rgba(0,0,0,0.18)]"
                    style={{
                      width: SCROLL_TO_BOTTOM_BUTTON_SIZE_PX,
                      minWidth: SCROLL_TO_BOTTOM_BUTTON_SIZE_PX,
                      height: SCROLL_TO_BOTTOM_BUTTON_SIZE_PX,
                    }}
                    aria-label={resolveAccessibilityCopy(uiLocale).scrollToLatest}
                  >
                    <ChevronDown size={28} strokeWidth={1.85} />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {floatingToastMessage && (
                <motion.div
                  key="copy-toast"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  className="pointer-events-none absolute inset-x-0 z-30 flex justify-center"
                  style={{ bottom: copyToastBottomOffsetPx }}
                >
                  <div className="flex items-center gap-2 rounded-full bg-black px-4 py-2.5 text-white shadow-[0_4px_16px_rgba(15,23,42,0.24),0_1px_4px_rgba(0,0,0,0.2)]">
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-black">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                    <span className="text-[14px] font-medium text-white">
                      {floatingToastMessage}
                    </span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            {speechLengthCardOpen ? (
              <motion.div
                aria-hidden
                data-qa="speech-length-scrim"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.2 }}
                onClick={handleSpeechLengthClose}
                className="absolute inset-0 z-30 bg-slate-950/30"
              />
            ) : null}
            {speechLengthCardOpen ? (
              <div
                className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-end justify-center px-3"
                style={{ bottom: copyToastBottomOffsetPx, paddingTop: nativeChatTopSpacerPx + 12 }}
              >
                <SpeechLengthCard
                  copy={firstRunCopy}
                  selected={selectedSpeechLengthLevel}
                  disabled={isApplyingSpeechLength}
                  onApply={(level) => { void handleSpeechLengthSelect(level, 'card') }}
                  onClose={handleSpeechLengthClose}
                />
              </div>
            ) : null}
            {showEmptyState && !directPeerMember && !trialSpeechLength && (
              <ConversationEmptyState uiLocale={uiLocale} topInsetPx={trialTopInsetPx} />
            )}
            <AnimatePresence>
              {showConnectingOverlay && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  className="pointer-events-none absolute inset-0 z-[15] bg-slate-950/18 backdrop-blur-[1px]"
                >
                  <div className="absolute inset-0 flex items-center justify-center px-6">
                    <div className="flex items-center gap-2 rounded-full bg-white/92 px-4 py-2.5 shadow-[0_6px_20px_rgba(15,23,42,0.14)]">
                      <Loader2 size={18} className="animate-spin text-amber-500" />
                      {/* The speak trial shows no words but its card (owner, 2026-11-25). */}
                      {trialSpeechLength ? null : (
                        <p className="text-sm font-medium text-slate-700" data-qa={isAutoReconnecting ? 'stt-reconnecting-label' : undefined}>
                          {isAutoReconnecting ? sttReconnectCopy.reconnecting : connectingLabel}
                        </p>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <AnimatePresence>
            {renameConversationDialogOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="absolute inset-0 z-[60] flex items-start justify-center bg-black/40 px-5 pb-8"
                style={{
                  paddingTop: "calc(env(safe-area-inset-top, 0px) + 56px)",
                }}
                onClick={closeRenameConversationDialog}
              >
                <motion.div
                  initial={{ opacity: 0, y: 12, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.98 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  role="dialog"
                  aria-modal="true"
                  aria-label={roomManagementCopy.renameDialogTitle}
                  onClick={(event) => event.stopPropagation()}
                  className="w-full max-w-[20rem] rounded-2xl border border-gray-200 bg-white p-4 shadow-xl"
                >
                  <p className="text-sm font-semibold text-gray-900">
                    {roomManagementCopy.renameDialogTitle}
                  </p>
                  <label className="mt-3 block text-sm font-medium text-gray-700">
                    {roomManagementCopy.renameFieldLabel}
                  </label>
                  <input
                    ref={renameConversationInputRef}
                    type="text"
                    value={renameConversationValue}
                    onChange={(event) => setRenameConversationValue(event.target.value)}
                    placeholder={roomManagementCopy.renameFieldPlaceholder}
                    disabled={isRenamingConversation}
                    maxLength={120}
                    className="mt-2 h-11 w-full rounded-xl border border-gray-300 px-3 text-[0.98rem] text-gray-900 outline-none transition focus:border-gray-400 focus:ring-2 focus:ring-gray-200 disabled:cursor-not-allowed disabled:bg-gray-100"
                  />
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={closeRenameConversationDialog}
                      disabled={isRenamingConversation}
                      className="inline-flex h-10 items-center justify-center rounded-lg border border-gray-300 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {roomManagementCopy.renameCancelLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void handleRenameConversationConfirm()
                      }}
                      disabled={isRenamingConversation}
                      className="inline-flex h-10 items-center justify-center rounded-lg bg-gray-900 text-sm font-semibold text-white transition-colors hover:bg-gray-800 disabled:cursor-not-allowed disabled:bg-gray-400"
                    >
                      {isRenamingConversation
                        ? roomManagementCopy.renamingLabel
                        : roomManagementCopy.renameConfirmLabel}
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
            {leftPerson && (
              <LeftPersonDialog
                key={leftPerson.userId}
                person={leftPerson}
                conversationId={conversationId || null}
                uiLocale={uiLocale}
                canInvite={!voiceTalkParticipants.some((participant) => participant.userId === leftPerson.userId)}
                onOpenProfile={handleOpenProfileForBubble}
                onClose={closeLeftPerson}
              />
            )}
            {deleteConversationDialogOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="absolute inset-0 z-[60] flex items-center justify-center bg-black/40 px-5"
                onClick={closeDeleteConversationDialog}
              >
                <motion.div
                  initial={{ opacity: 0, y: 12, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.98 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  role="dialog"
                  aria-modal="true"
                  aria-label={isMultiMember ? leaveConversationCopy.dialogTitle : deleteConversationCopy.dialogTitle}
                  onClick={(event) => event.stopPropagation()}
                  className="w-full max-w-[19rem] rounded-2xl border border-gray-200 bg-white p-4 shadow-xl"
                >
                  <p className="text-sm font-semibold text-gray-900">
                    {isMultiMember ? leaveConversationCopy.dialogTitle : deleteConversationCopy.dialogTitle}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-gray-600">
                    {isMultiMember ? leaveConversationCopy.dialogMessage : deleteConversationCopy.dialogMessage}
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <button
                      ref={deleteConversationCancelButtonRef}
                      type="button"
                      onClick={closeDeleteConversationDialog}
                      disabled={isDeletingConversation}
                      className="inline-flex h-10 items-center justify-center rounded-lg border border-gray-300 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isMultiMember ? leaveConversationCopy.cancelLabel : deleteConversationCopy.cancelLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void handleDeleteConversationConfirm()
                      }}
                      disabled={isDeletingConversation}
                      className="inline-flex h-10 items-center justify-center rounded-lg bg-rose-600 text-sm font-semibold text-white transition-colors hover:bg-rose-700 disabled:cursor-not-allowed disabled:bg-rose-400"
                    >
                      {isMultiMember
                        ? (isDeletingConversation ? leaveConversationCopy.leavingLabel : leaveConversationCopy.confirmLabel)
                        : (isDeletingConversation ? deleteConversationCopy.deletingLabel : deleteConversationCopy.confirmLabel)}
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
            {showAccountMenuItems && deleteAccountDialogOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="absolute inset-0 z-[60] flex items-center justify-center bg-black/40 px-5"
                onClick={closeDeleteAccountDialog}
              >
                <motion.div
                  initial={{ opacity: 0, y: 12, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.98 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  role="dialog"
                  aria-modal="true"
                  aria-label={deleteAccountLabel}
                  onClick={(event) => event.stopPropagation()}
                  className="w-full max-w-[19rem] rounded-2xl border border-gray-200 bg-white p-4 shadow-xl"
                >
                  <p className="text-sm font-semibold text-gray-900">
                    {deleteAccountLabel}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-gray-600">
                    {deleteAccountConfirmMessage}
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <button
                      ref={deleteAccountCancelButtonRef}
                      type="button"
                      onClick={closeDeleteAccountDialog}
                      disabled={isAuthActionPending}
                      className="inline-flex h-10 items-center justify-center rounded-lg border border-gray-300 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {deleteAccountCancelLabel}
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteAccountConfirm}
                      disabled={isAuthActionPending}
                      className="inline-flex h-10 items-center justify-center rounded-lg bg-rose-600 text-sm font-semibold text-white transition-colors hover:bg-rose-700 disabled:cursor-not-allowed disabled:bg-rose-400"
                    >
                      {deleteAccountConfirmLabel}
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Hash Rush's 💬 up: the game's ready-made lines right above the
              composer, over the game (47), sent as normal room messages. */}
          {hashRushQuickChatVisible ? (
            <div ref={hashRushQuickChatRef} className={`relative z-[48] shrink-0 border-t border-gray-100 bg-white`}>
              <HashRushQuickChatBar uiLocale={uiLocale} onSend={handleHashRushQuickChat} />
            </div>
          ) : null}

          {/* Bottom Bar with STT / Text Composer Toggle */}
          <motion.div
            layout={!composerShown}
            layoutDependency={composerShown}
            onLayoutAnimationComplete={syncNativeBottomBarClearance}
            onTransitionEnd={syncNativeBottomBarClearance}
            ref={bottomBarRef}
            data-qa="live-demo-bottom-bar"
            // Above the Hash Rush game while its 💬 has the composer up. Quick
            // chat above it carries the line.
            className={`relative shrink-0 border-t bg-white ${hashRushGameChatShown ? 'z-[48] ' : ''}${
              hashRushQuickChatVisible ? 'border-white' : 'border-gray-100'
            }`}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            style={{
              paddingTop: `${bottomBarTopPaddingPx}px`,
              paddingBottom: bottomBarPaddingBottom,
              transition: bottomBarKeyboardTransition,
              paddingLeft: 'max(calc(env(safe-area-inset-left) + 10px), 14px)',
              paddingRight: 'max(calc(env(safe-area-inset-right) + 10px), 14px)',
            }}
          >
            {replyTarget && !isBlockedCounterpart ? (
              <MessageReplyComposerBar reference={replyTarget} onCancel={handleCancelReply} />
            ) : null}
            {isBlockedCounterpart ? (
              <div
                data-qa="live-demo-blocked-bottom-bar"
                className="flex items-center justify-center py-3 text-[0.92rem] font-medium text-gray-400"
              >
                {blockedComposerMessageLabel}
              </div>
            ) : voiceMessageBarShown && conversationId ? (
              <VoiceMessageBar key={conversationId} locale={uiLocale} sendLabel={composerCopy.sendMessageLabel} onSend={handleVoiceMessageSend} onClose={closeVoiceMessageBar} />
            ) : (
            <AnimatePresence initial={false} mode="popLayout">
              {composerShown ? (
                <motion.div
                  key="composer-bottom-bar"
                  layout={false}
                  layoutDependency={composerShown}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
                  className={isDuoCall ? 'flex items-center gap-2' : 'flex items-end gap-1.5'}
                  data-qa={isDuoCall ? 'duo-call-bottom-bar' : undefined}
                >
                  <motion.div
                    className={isDuoCall
                      // The call screen: the face and "+" step aside while typing, so the text box takes the row.
                      ? `flex shrink-0 items-center gap-2 transition-[max-width,opacity,margin] duration-200 ease-out ${
                        isComposerTextareaFocused ? 'pointer-events-none -me-2 max-w-0 overflow-hidden opacity-0' : 'max-w-[120px] opacity-100'
                      }`
                      : 'flex shrink-0 items-end justify-center self-end'}
                    aria-hidden={isDuoCall && isComposerTextareaFocused ? true : undefined}
                  >
                    {trialSpeechLength ? (
                      <button
                        type="button"
                        data-qa="live-demo-trial-voice-mode"
                        aria-label={composerCopy.switchToVoiceModeLabel}
                        onClick={handleToggleComposer}
                        className="inline-flex shrink-0 items-center justify-center self-end rounded-full bg-gray-100 text-gray-600 active:scale-95"
                        style={{ width: COMPOSER_MODE_CONTROL_SIZE_PX, height: COMPOSER_MODE_CONTROL_SIZE_PX }}
                      >
                        <Mic size={Math.round(COMPOSER_MODE_CONTROL_SIZE_PX * 0.5)} strokeWidth={2.1} />
                      </button>
                    ) : isDuoCall ? (
                      <>
                        {/* The viewer's own face, large, rippling while they speak. */}
                        <DuoCallSelfFace
                          image={typeof session?.user?.image === 'string' ? session.user.image : null}
                          name={typeof session?.user?.name === 'string' ? session.user.name : null}
                          speaking={duoSelfSpeaking}
                          micOn={!voiceTalkListenOnly}
                          sizePx={DUO_CALL_SELF_FACE_PX}
                        />
                        {/* Photo and PiP. */}
                        <ChatActionPlusButton
                          open={actionPanelOpen}
                          label={conversationImageCopy.attach}
                          sizePx={COMPOSER_SHELL_MIN_HEIGHT_PX}
                          variant="glass"
                          onToggle={handleActionPanelToggle}
                        />
                      </>
                    ) : (
                      <ChatActionPlusButton
                        open={actionPanelOpen}
                        label={conversationImageCopy.attach}
                        sizePx={COMPOSER_MODE_CONTROL_SIZE_PX}
                        onToggle={handleActionPanelToggle}
                      />
                    )}
                  </motion.div>

                  <motion.form
                    onSubmit={handleComposerSubmit}
                    className={`flex min-w-0 flex-1 items-end self-end ${voiceMessageAvailable ? 'gap-2.5' : 'gap-1.5'}`}
                  >
                    <div
                      className={isDuoCall
                        ? 'flex min-w-0 flex-1 items-end overflow-visible rounded-[1.4rem] border border-white/40 bg-white/95 px-2 shadow-[0_4px_16px_rgba(2,6,23,0.25)]'
                        : 'flex min-w-0 flex-1 items-end overflow-visible rounded-[0.95rem] border border-gray-200 bg-white px-1 shadow-none'}
                      style={{ height: `${Math.max(COMPOSER_SHELL_MIN_HEIGHT_PX, composerTextareaHeightPx)}px` }}
                    >
                      <div className="flex min-w-0 flex-1 items-end px-1">
                        <textarea
                          ref={composerTextareaRef}
                          data-qa="live-demo-composer-textarea"
                          defaultValue={composerDraftRef.current}
                          onChange={handleComposerDraftChange}
                          onFocus={handleComposerTextareaFocus}
                          onBlur={handleComposerTextareaBlur}
                          onKeyDown={(event) => {
                            // PC keyboard: Enter sends, Shift+Enter is a newline.
                            // Touch keyboard keeps Enter as a newline; IME Enter only commits.
                            const action = composerEnterAction({
                              key: event.key,
                              shiftKey: event.shiftKey,
                              isComposing: event.nativeEvent.isComposing,
                              keyCode: event.nativeEvent.keyCode,
                              touchInput: isTouchInput(),
                            })
                            if (action === 'send') {
                              event.preventDefault()
                              event.currentTarget.form?.requestSubmit()
                            }
                          }}
                          rows={1}
                          placeholder={composerCopy.composerPlaceholder}
                          className="block box-border h-full min-h-0 flex-1 resize-none self-end bg-transparent px-0.5 py-[7px] text-[16px] leading-[22px] text-gray-900 outline-none placeholder:text-gray-400"
                          style={{ height: `${composerTextareaHeightPx}px` }}
                        />
                      </div>
                      {voiceMessageButtonShown ? (
                        // Inside the box at its end (owner, 2026-12-30). The tap area is
                        // wider and taller than the icon; it ends a finger's gap before
                        // the text and before the send button. With text in the box it
                        // steps aside, so a tap at the end of a line never records.
                        <button
                          type="button"
                          data-qa="composer-voice-message"
                          aria-label={resolveVoiceMessageCopy(uiLocale).name}
                          disabled={isSttSessionRunning || voiceTalkState.joined}
                          // Keeps the box focused until the tap is through (iOS drops it on mousedown).
                          onPointerDown={(event) => event.preventDefault()}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={openVoiceMessageBar}
                          className="relative ms-1.5 inline-flex h-[35px] w-10 shrink-0 items-center justify-center self-end rounded-full text-gray-500 before:absolute before:inset-x-0 before:-bottom-[5px] before:-top-3 before:content-[''] active:scale-95 disabled:opacity-35"
                        >
                          <Mic size={20} strokeWidth={2.1} aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>

                    <button
                      type="submit"
                      disabled={!composerCanSend}
                      onPointerDown={(event) => {
                        // Do not let the send button steal focus from the textarea.
                        event.preventDefault()
                      }}
                      // iOS blurs on the tap's mousedown even after that: over a
                      // game the composer then drops and the click misses.
                      onMouseDown={(event) => event.preventDefault()}
                      aria-label={composerCopy.sendMessageLabel}
                      data-qa={isDuoCall ? 'duo-call-send' : undefined}
                      className={`inline-flex shrink-0 items-center justify-center self-end rounded-full transition-all duration-200 active:scale-95 ${
                        composerCanSend
                          ? 'bg-gradient-to-br from-amber-400 to-orange-500 text-white'
                          : isDuoCall
                            // The call screen: the send button is always there, dimmed until there is text.
                            ? 'bg-white/25 text-white/80 backdrop-blur-md'
                            : 'bg-transparent text-gray-300'
                      }`}
                      style={{
                        width: `${COMPOSER_MODE_CONTROL_SIZE_PX}px`,
                        height: `${COMPOSER_MODE_CONTROL_SIZE_PX}px`,
                      }}
                    >
                      <svg
                        aria-hidden
                        viewBox="0 0 24 24"
                        className="h-5 w-5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M12 18.5V6.5" />
                        <path d="M7.75 10.75L12 6.5l4.25 4.25" />
                      </svg>
                    </button>
                  </motion.form>
                </motion.div>
              ) : (
                <motion.div
                  key="default-bottom-bar"
                  layout
                  layoutDependency={composerShown}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={{ duration: 0.11, ease: [0.22, 1, 0.36, 1] }}
                  className="grid items-end"
                  style={{
                    // minmax(0, 1fr) keeps Start centered whatever the side cells hold.
                    gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
                  }}
                >
                  <motion.div
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -12 }}
                    transition={{ duration: 0.09, ease: 'easeOut' }}
                    // "+" (voice talk, PiP) and photo on the left.
                    className="flex w-full min-w-0 items-center gap-1 self-end"
                  >
                    {/* The speak trial: no "+" (owner, 2026-11-25); its keyboard is on the right. */}
                    {trialSpeechLength ? (
                      <span aria-hidden="true" className="shrink-0" style={{ width: VOICE_MODE_SIDE_BUTTON_SIZE_PX, height: VOICE_MODE_SIDE_BUTTON_SIZE_PX }} />
                    ) : (
                      <ChatActionPlusButton
                        open={actionPanelOpen}
                        label={conversationImageCopy.attach}
                        sizePx={VOICE_MODE_SIDE_BUTTON_SIZE_PX}
                        iconSizePx={VOICE_MODE_SIDE_ICON_SIZE_PX}
                        variant="plain"
                        onToggle={handleActionPanelToggle}
                      />
                    )}
                    {conversationId && viewerUserId ? (
                      <button
                        type="button"
                        data-qa="live-demo-photo-button"
                        onClick={() => photoPickerRef.current?.()}
                        aria-label={conversationImageCopy.choose}
                        className="inline-flex shrink-0 items-center justify-center text-gray-500 transition-all duration-200 hover:text-gray-700 active:scale-95"
                        style={{
                          width: `${VOICE_MODE_SIDE_BUTTON_SIZE_PX}px`,
                          height: `${VOICE_MODE_SIDE_BUTTON_SIZE_PX}px`,
                        }}
                      >
                        <ImageIcon size={VOICE_MODE_SIDE_ICON_SIZE_PX} strokeWidth={2} />
                      </button>
                    ) : null}
                  </motion.div>

                  <motion.div className="flex self-end justify-center">
                    <button
                      ref={micButtonRef}
                      data-qa="live-demo-mic-button"
                      onPointerDown={handleMicPointerDown}
                      onPointerUp={handleMicPointerUp}
                      onPointerCancel={handleMicPointerCancel}
                      onClick={handleMicClick}
                      // In a voice talk the call runs speech-to-text itself.
                      disabled={(isPreparingStart && !isConnecting) || voiceTalkState.joined}
                      aria-label={isReady || isConnecting ? VOICE_MODE_STOP_LABEL : VOICE_MODE_START_LABEL}
                      className="relative flex items-center justify-center px-[18px] transition-all duration-200 active:scale-95 disabled:opacity-50 data-[press-pending]:scale-95 data-[press-pending]:opacity-60"
                      style={{
                        width: `${VOICE_MODE_STT_BUTTON_WIDTH_PX}px`,
                        height: `${VOICE_MODE_STT_BUTTON_HEIGHT_PX}px`,
                        borderRadius: `${VOICE_MODE_STT_BUTTON_RADIUS_PX}px`,
                      }}
                    >
                      {/* The ripple/ping layers scale up to 2x past the button and sit above the
                          neighbouring photo button, so they must never receive touches: a tap on
                          the photo icon would otherwise land here and stop STT on pointer-up. */}
                      {showRipple && (
                        <span
                          className="pointer-events-none absolute inset-0 bg-red-400 transition-transform duration-150"
                          style={{
                            transform: `scale(${rippleScale})`,
                            opacity: 0.25,
                            borderRadius: `${VOICE_MODE_STT_BUTTON_RADIUS_PX}px`,
                          }}
                        />
                      )}

                      {trialHighlightStart && !isReady && !showConnectingOverlay && (
                        <span
                          data-qa="speak-trial-start-pulse"
                          className="pointer-events-none absolute inset-0 bg-amber-400 opacity-50 animate-ping"
                          style={{ borderRadius: `${VOICE_MODE_STT_BUTTON_RADIUS_PX}px` }}
                        />
                      )}

                      {isReady && (
                        <span
                          className="pointer-events-none absolute inset-0 bg-red-500 opacity-20 animate-ping"
                          style={{ borderRadius: `${VOICE_MODE_STT_BUTTON_RADIUS_PX}px` }}
                        />
                      )}

                      <span
                        className={`relative flex h-full w-full items-center justify-center gap-3 px-[18px] shadow-lg ${
                          isLimitReached
                            ? 'bg-gray-300'
                            : isReady
                              ? 'bg-red-500'
                              : showConnectingOverlay
                                ? 'bg-gray-300'
                                : 'bg-gradient-to-br from-amber-400 to-orange-500'
                        }`}
                        style={{ borderRadius: `${VOICE_MODE_STT_BUTTON_RADIUS_PX}px` }}
                      >
                        {showConnectingOverlay ? (
                          <Loader2 size={VOICE_MODE_STT_ICON_SIZE_PX} className="shrink-0 animate-spin text-white" />
                        ) : isReady ? (
                          <span
                            aria-hidden
                            className="shrink-0 rounded-[4px] bg-white"
                            style={{
                              width: `${VOICE_MODE_STT_STOP_SIZE_PX}px`,
                              height: `${VOICE_MODE_STT_STOP_SIZE_PX}px`,
                            }}
                          />
                        ) : (
                          <Mic size={VOICE_MODE_STT_ICON_SIZE_PX} className="shrink-0 text-white" />
                        )}
                        <span className="text-[0.98rem] font-semibold tracking-[0.01em] text-white">
                          {isReady ? VOICE_MODE_STOP_LABEL : VOICE_MODE_START_LABEL}
                        </span>
                      </span>
                    </button>
                  </motion.div>

                  {/* Speaker / earphone next to Start, the keyboard on the far right. */}
                  <div className="flex w-full min-w-0 items-center justify-end gap-1 self-end">
                    {earphoneModeGate.controlVisible && (
                      <button
                        type="button"
                        data-qa="live-demo-earphone-mode-toggle"
                        onPointerDown={(event) => event.preventDefault()}
                        onClick={handleEarphoneModeToggle}
                        disabled={voiceTalkState.joined}
                        aria-label={earphoneModeControlLabel}
                        aria-pressed={isEarphoneModeOn}
                        // Dimmed like the mic button while the call decides what is read aloud.
                        className={`relative inline-flex shrink-0 items-center justify-center transition-all duration-200 active:scale-95 disabled:pointer-events-none disabled:opacity-40 ${
                          isEarphoneModeOn ? 'text-amber-500' : 'text-gray-500 hover:text-gray-700'
                        }`}
                        style={{
                          width: `${VOICE_MODE_SIDE_BUTTON_SIZE_PX}px`,
                          height: `${VOICE_MODE_SIDE_BUTTON_SIZE_PX}px`,
                        }}
                      >
                        {speakerModeOnSpeaker ? <Volume2 size={VOICE_MODE_SIDE_ICON_SIZE_PX} strokeWidth={2} /> : <Headphones size={VOICE_MODE_SIDE_ICON_SIZE_PX} strokeWidth={2} />}
                        {isEarphoneModeOn && earphoneModeReadLanguage && (
                          // The language it reads aloud, so a wrong pick is visible at a glance.
                          <span
                            aria-hidden="true"
                            data-earphone-mode-read-language-flag={earphoneModeReadLanguage}
                            className="pointer-events-none absolute bottom-[6px] end-[3px] flex h-[15px] min-w-[19px] items-center justify-center rounded-full bg-white px-[2px] text-[10px] leading-none ring-1 ring-gray-200"
                          >
                            <LanguageFlag language={earphoneModeReadLanguage} className="text-[10px] leading-none" />
                          </span>
                        )}
                        {earphoneModeGate.waitingForEarphones && (
                          <span
                            aria-hidden="true"
                            data-earphone-mode-waiting-dot
                            className="pointer-events-none absolute end-[10px] top-[10px] h-[7px] w-[7px] rounded-full bg-gray-400 ring-2 ring-white"
                          />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      data-qa="live-demo-keyboard-mode-button"
                      onClick={handleToggleComposer}
                      aria-label={composerCopy.switchToKeyboardModeLabel}
                      className="inline-flex shrink-0 items-center justify-center text-gray-500 transition-all duration-200 hover:text-gray-700 active:scale-95"
                      style={{
                        width: `${VOICE_MODE_SIDE_BUTTON_SIZE_PX}px`,
                        height: `${VOICE_MODE_SIDE_BUTTON_SIZE_PX}px`,
                      }}
                    >
                      <Keyboard size={VOICE_MODE_SIDE_ICON_SIZE_PX} strokeWidth={2} />
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            )}
            {/* Photo picking and its preview (one for both input modes); the "+" panel opens the chooser. */}
            {conversationId && viewerUserId && !isBlockedCounterpart ? (
              <ConversationImageComposer conversationId={conversationId} locale={uiLocale} hideTrigger photoPickerRef={photoPickerRef}
                replyToId={replyTarget?.id ?? null}
                onSent={handlePhotoSent} onMenuOpenChange={setIsAttachmentMenuOpen} acceptSharedPhoto={isVisible} />
            ) : null}
            {(actionPanelOpen || actionPanelClosing) && !isBlockedCounterpart ? (
              <ChatActionPanel
                items={actionPanelItems}
                heightPx={actionPanelHeightPx}
                closing={actionPanelClosing}
                slideTransition={KEYBOARD_CLOSE_EASE}
                bottomOffset={`max(calc(env(safe-area-inset-bottom, 0px) + ${bottomBarBottomMarginPx}px), ${bottomBarBottomMarginPx}px)`}
              />
            ) : null}
          </motion.div>
          {earphoneModeNoticeOpen && (
            <MessageMediaDialog title={earphoneModeCopy.label} onClose={closeEarphoneModeNotice}>
              <EarphoneModeNoticeContent
                uiLocale={uiLocale}
                copy={earphoneModeCopy}
                earphonesConnected={nativeAudioRoute.earphonesConnected}
                earphonesRequired={!speakerMode}
                // The list the room's display-language page shows.
                languages={normalizedDisplayLanguageOptions}
                readLanguage={earphoneModeReadLanguage}
                onSelectReadLanguage={handleEarphoneModeReadLanguageSelect}
                // The speak trial asks nothing about other apps' sound: microphone only.
                captureSource={nativeDeviceAudioSupported && !speakerModeOnSpeaker && !trialSpeechLength ? sttCaptureSourcePick : undefined}
                onSelectCaptureSource={setSttCaptureSourcePick}
                deviceAudioViaBroadcast={isLikelyIOSPlatform()}
                onConfirm={closeEarphoneModeNotice}
                coinCostNotice={coinTtsCostNotice}
              />
            </MessageMediaDialog>
          )}
          {voiceTalkListenNoticeOpen && voiceTalkState.joined && !earphoneModeNoticeOpen && (
            // Read-aloud turned on in a call: the language question of speaker /
            // earphone mode. The call carries the audio, so no earphones and no
            // capture source are asked.
            <MessageMediaDialog title={earphoneModeCopy.label} onClose={() => setVoiceTalkListenNoticeOpen(false)}>
              <EarphoneModeNoticeContent
                uiLocale={uiLocale}
                copy={earphoneModeCopy}
                earphonesConnected={nativeAudioRoute.earphonesConnected}
                earphonesRequired={false}
                languages={normalizedDisplayLanguageOptions}
                readLanguage={earphoneModeReadLanguage}
                onSelectReadLanguage={handleEarphoneModeReadLanguageSelect}
                onConfirm={() => setVoiceTalkListenNoticeOpen(false)}
                coinCostNotice={coinTtsCostNotice}
              />
            </MessageMediaDialog>
          )}
          {earphoneCaptureNoticeOpen && !earphoneModeNoticeOpen && (
            <MessageMediaDialog title={earphoneModeBaseCopy.earphoneCaptureNoticeTitle} onClose={dismissEarphoneCaptureNotice}>
              <EarphoneCaptureSourceNoticeContent
                copy={earphoneModeBaseCopy}
                deviceAudioViaBroadcast={isLikelyIOSPlatform()}
                showMicrophone={earphoneCaptureNoticeParts.showMicrophone}
                showCaptureSource={earphoneCaptureNoticeParts.showCaptureSource}
                initialMicrophonePick={earphoneMicrophonePick ?? 'phone'}
                initialSource={earphoneCaptureNoticeParts.initialSource}
                onConfirm={confirmEarphoneCaptureNotice}
              />
            </MessageMediaDialog>
          )}
          {screenCaptureNoticeOpen && (
            <MessageMediaDialog title={earphoneModeCopy.screenCaptureNoticeTitle} onClose={cancelScreenCaptureNotice}>
              <div data-qa="live-demo-screen-capture-notice" className="flex flex-col items-center px-2 pb-1 pt-4 text-center">
                {/* Earphone mode's own icon, with a screen-share badge: the
                    request comes from earphone mode. */}
                <span aria-hidden="true" className="relative flex rounded-full bg-amber-100/80 p-2">
                  <span
                    className="flex h-16 w-16 items-center justify-center rounded-full text-white shadow-[0_10px_24px_-8px_rgba(249,115,22,0.55)]"
                    style={{ backgroundImage: 'linear-gradient(135deg, #fbbf24 0%, #f97316 100%)' }}
                  >
                    <Headphones size={30} strokeWidth={2.1} />
                  </span>
                  <span className="absolute -bottom-0.5 -end-0.5 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-gray-900 text-white">
                    <ScreenShare size={15} strokeWidth={2.3} />
                  </span>
                </span>
                <h2 className="mt-5 text-xl font-bold leading-tight text-gray-900">
                  {earphoneModeCopy.screenCaptureNoticeTitle}
                </h2>
                <p className="mt-1.5 text-lg font-semibold leading-snug text-orange-500">
                  {earphoneModeCopy.screenCaptureNoticeBody}
                </p>
                <p data-screen-capture-notice-reason className="mt-3 text-[0.95rem] font-medium leading-relaxed text-gray-700">
                  {earphoneModeCopy.screenCaptureNoticeReason}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-gray-500">
                  {earphoneModeCopy.screenCaptureNoticeOffHint}
                </p>
                <button
                  type="button"
                  data-screen-capture-notice-continue
                  onClick={confirmScreenCaptureNotice}
                  className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-2xl text-base font-semibold text-white shadow-[0_8px_20px_-10px_rgba(249,115,22,0.7)] transition-transform active:scale-[0.98]"
                  style={{ backgroundImage: 'linear-gradient(90deg, #f59e0b 0%, #f97316 100%)' }}
                >
                  {earphoneModeCopy.screenCaptureNoticeContinueLabel}
                </button>
                <button
                  type="button"
                  onClick={cancelScreenCaptureNotice}
                  className="mt-2 inline-flex h-10 w-full items-center justify-center rounded-2xl text-sm font-semibold text-gray-500 transition-colors hover:bg-gray-50"
                >
                  {earphoneModeCopy.screenCaptureNoticeCancelLabel}
                </button>
                <label className="mt-3 inline-flex cursor-pointer select-none items-center gap-2 text-sm text-gray-500">
                  <input
                    type="checkbox"
                    data-screen-capture-notice-dont-show-again
                    checked={screenCaptureNoticeDontShowAgain}
                    onChange={(event) => setScreenCaptureNoticeDontShowAgain(event.target.checked)}
                    className="h-4 w-4 rounded border-gray-300 accent-orange-500"
                  />
                  {earphoneModeCopy.screenCaptureNoticeDontShowAgainLabel}
                </label>
              </div>
            </MessageMediaDialog>
          )}
        </div>
      </div>
      </HashRushRoomContext.Provider>
      </VoiceTalkRoomContext.Provider>
      </MessageReplyProvider>
      </PinyinReaderProvider>
    </PhoneFrame>
  )
})

export default LivePhoneDemo
