import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const liveDemoSource = readFileSync(new URL('./LivePhoneDemo.tsx', import.meta.url), 'utf8')
const noticeSource = readFileSync(new URL('./EarphoneModeNotice.tsx', import.meta.url), 'utf8')
const logicSource = readFileSync(new URL('./live-phone-demo.earphone-mode.logic.ts', import.meta.url), 'utf8')
const composerSource = readFileSync(new URL('./ConversationImageComposer.tsx', import.meta.url), 'utf8')
const legacySource = readFileSync(new URL('./LivePhoneDemoLegacy.tsx', import.meta.url), 'utf8')
const ttsSettingsSource = readFileSync(new URL('../../context/tts-settings.tsx', import.meta.url), 'utf8')
const layoutSource = readFileSync(new URL('../../app/layout.tsx', import.meta.url), 'utf8')

function between(source: string, startMarker: string, endMarker: string): string {
  const start = source.indexOf(startMarker)
  const end = source.indexOf(endMarker, start + startMarker.length)
  expect(start).toBeGreaterThanOrEqual(0)
  expect(end).toBeGreaterThan(start)
  return source.slice(start, end)
}

describe('earphone mode wiring', () => {
  it('keeps the global TTS setting fixed off and the legacy UI on its single key', () => {
    expect(ttsSettingsSource).toContain('const FIXED_TTS_ENABLED = false')
    expect(liveDemoSource).toContain('enableTts: enableAutoTTS && isSoundEnabled,')
    expect(legacySource).toContain('speakingPlaybackKey={speakingItem?.playbackKey ?? pendingManualTtsTarget?.playbackKey}')
    expect(legacySource).not.toContain('pendingPlaybackKeys')
    expect(legacySource).not.toContain('earphone')
  })

  it('shows the controls only when the shell reports audio routes', () => {
    const voiceBar = between(liveDemoSource, 'key="default-bottom-bar"', 'data-qa="live-demo-keyboard-mode-button"')
    expect(voiceBar).toContain('{earphoneModeGate.controlVisible && (')
    expect(voiceBar).toContain('data-qa="live-demo-earphone-mode-toggle"')
    expect(voiceBar).toContain('aria-pressed={isEarphoneModeOn}')
    expect(voiceBar).toContain("gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)'")
    const menuItem = between(liveDemoSource, 'const earphoneModeMenuItem = useMemo', '), [')
    expect(menuItem).toContain('earphoneModeGate.controlVisible')
    expect(menuItem).toContain(': undefined')
  })

  it('reads only in the visible room, after history hydration, with the gate open', () => {
    const armCondition = between(liveDemoSource, 'const shouldArmEarphoneAutoRead =', 'const synthesizeBubbleTtsViaApiRef')
    expect(armCondition).toContain('earphoneModeGate.autoReadActive')
    expect(armCondition).toContain('isVisible')
    expect(armCondition).toContain('!isBlockedCounterpart')
    expect(armCondition).toContain('isEarphoneAutoReadHistoryReady')
    expect(liveDemoSource).toContain('const isEarphoneAutoReadHistoryReady = isStorageHydrated && !isInitialServerHydrationPending')
  })

  it('re-checks the gate from the stores on every player step', () => {
    const step = between(liveDemoSource, 'const processTtsQueue = useCallback(() => {', 'const queue = ttsQueueRef.current')
    expect(step).toContain('!earphoneAutoReadArmedRef.current || !isEarphoneAutoReadGateOpenNow()')
    expect(step).toContain('keepManualTtsQueueItems(ttsQueueRef.current)')
    const gate = between(liveDemoSource, 'function isEarphoneAutoReadGateOpenNow(): boolean {', 'function bytesToBase64')
    expect(gate).toContain('getNativeAudioRouteSnapshot()')
    expect(gate).toContain('getEarphoneModePreferenceSnapshot()')
  })

  it('flags only auto clips with stopOnEarphoneDisconnect and sizes the native watchdog by clip length', () => {
    const nativePlay = between(liveDemoSource, 'const playViaNativeBridge = async () => {', 'const playViaHtmlAudio = async () => {')
    // Speaker mode (app 2.3.2+) plays out loud on purpose, so it never sets the flag.
    expect(nativePlay).toContain("...(next.mode === 'auto' && !isSpeakerModeClient() ? { stopOnEarphoneDisconnect: true } : {})")
    expect(nativePlay).toContain('resolveNativeTtsWatchdogTimeoutMs({')
    expect(nativePlay).toContain('shouldTreatNativeTtsPostAsStart(isNativeAudioRouteSupported(getNativeAudioRouteSnapshot()))')
    expect(liveDemoSource).not.toContain('NATIVE_TTS_EVENT_TIMEOUT_MS')
  })

  it('marks HTML playback as playing on the playing event', () => {
    const htmlPlay = between(liveDemoSource, 'const playViaHtmlAudio = async () => {', '// iOS shells always play natively')
    expect(htmlPlay).toContain('audio.onplaying = () => {')
    expect(htmlPlay).toContain('markPlaybackStarted()')
  })

  it('awaits a fresh route before Android auto audio and leaves manual audio unchanged', () => {
    const htmlPlay = between(liveDemoSource, 'const playViaHtmlAudio = async () => {', '// iOS shells always play natively')
    expect(htmlPlay).toContain("if (next.mode === 'auto' && isNativeApp())")
    expect(htmlPlay).toContain('const connected = isSpeakerModeClient() || await confirmNativeEarphonesConnected()')
    expect(htmlPlay).toContain('!connected || !earphoneAutoReadArmedRef.current || !isEarphoneAutoReadGateOpenNow()')
    expect(htmlPlay.indexOf('await confirmNativeEarphonesConnected()')).toBeLessThan(htmlPlay.indexOf('audio.play()'))
  })

  it('retries rejected autoplay through the queue instead of resuming the stale element', () => {
    const rejectedPlay = between(liveDemoSource, 'audio.play().catch(() => {', '// iOS shells always play natively')
    expect(rejectedPlay).toContain('cleanupCurrentAudio()')
    expect(rejectedPlay).toContain('ttsQueueRef.current.unshift(next)')
    const resume = between(liveDemoSource, 'const resumeTtsPlayback = useCallback', 'const clearStopClickResumeTimers')
    expect(resume).toContain('isTtsProcessingRef.current && currentTtsItemRef.current')
    expect(resume).toContain("current.getAttribute('src')")
  })

  it('closes the gate on a native earphone stop before the queue moves', () => {
    const listener = between(liveDemoSource, 'const handleNativeTtsEvent = (event: Event) => {', 'window.addEventListener(NATIVE_TTS_EVENT')
    expect(listener).toContain('applyNativeTtsEvent(')
    expect(listener).toContain('markEarphonesDisconnected: markNativeAudioRouteDisconnected,')
    expect(listener).toContain('advanceQueue: () => processTtsQueueRef.current(),')
  })

  it('stops only the auto clip on a falling edge and keeps manual playback', () => {
    const stop = between(liveDemoSource, 'const stopEarphoneAutoTtsPlayback = useCallback(() => {', '}, [cleanupCurrentAudio')
    expect(stop).toContain('keepManualTtsQueueItems(ttsQueueRef.current)')
    expect(stop).toContain('shouldStopCurrentClipOnEarphoneFallingEdge(currentTtsItemRef.current)')
    expect(liveDemoSource).toContain('const closeWhenGateCloses = () => {')
    expect(liveDemoSource).toContain('subscribeNativeAudioRoute(closeWhenGateCloses)')
  })

  it('shows the notice on every off -> on and re-reads the route', () => {
    const toggle = between(liveDemoSource, 'const handleEarphoneModeToggle = useCallback(() => {', '}, [primeAudioPlayback])')
    expect(toggle).toContain('resolveEarphoneModeToggle(getEarphoneModePreferenceSnapshot())')
    expect(toggle).toContain('if (toggle.requestRoute) requestNativeAudioRoute()')
    expect(toggle).toContain('if (toggle.showNotice) setEarphoneModeNoticeOpen(true)')
    expect(liveDemoSource).toContain('<MessageMediaDialog title={earphoneModeCopy.label} onClose={closeEarphoneModeNotice}>')
    expect(liveDemoSource).toContain('earphonesConnected={nativeAudioRoute.earphonesConnected}')
    expect(noticeSource).toContain("data-earphone-status={earphonesConnected ? 'connected' : 'disconnected'}")
  })

  it('warns before Start opens the system screen prompt, once per earphone-mode session', () => {
    const mic = between(liveDemoSource, 'const performMicAction = useCallback((source: SttStopSource) => {', 'const confirmScreenCaptureNotice')
    expect(mic).toContain("sttCaptureSource === 'device_audio'")
    expect(mic).toContain('&& !screenCaptureNoticeAcknowledgedRef.current')
    expect(mic).toContain('&& !readScreenCaptureNoticeDismissed()')
    expect(mic).toContain('setScreenCaptureNoticeOpen(true)')
    expect(mic.indexOf('setScreenCaptureNoticeOpen(true)')).toBeLessThan(mic.lastIndexOf('void handleStartRecording()'))
    const confirm = between(liveDemoSource, 'const confirmScreenCaptureNotice = useCallback(() => {', '}, [handleStartRecording, screenCaptureNoticeDontShowAgain])')
    // "Don't show this again" starts checked.
    expect(liveDemoSource).toContain('useState(true)')
    expect(liveDemoSource).toContain('data-screen-capture-notice-dont-show-again')
    expect(confirm).toContain('screenCaptureNoticeAcknowledgedRef.current = true')
    expect(confirm).toContain('if (screenCaptureNoticeDontShowAgain) writeScreenCaptureNoticeDismissed()')
    expect(confirm).toContain('void handleStartRecording()')
    const reset = between(liveDemoSource, 'useEffect(() => subscribeEarphoneModePreference(() => {', '}), [])')
    expect(reset).toContain('screenCaptureNoticeAcknowledgedRef.current = false')
    expect(liveDemoSource).toContain('{earphoneModeCopy.screenCaptureNoticeBody}')
  })

  it('reads one language per session: picked in the notice, kept in memory only, dropped on every edge', () => {
    expect(liveDemoSource).toContain(
      'const [earphoneModeReadLanguagePick, setEarphoneModeReadLanguagePick] = useState<EarphoneModeReadLanguagePick | null>(null)',
    )
    const reset = between(liveDemoSource, 'useEffect(() => subscribeEarphoneModePreference(() => {', '}), [])')
    expect(reset).toContain('setEarphoneModeReadLanguagePick(null)')
    const select = between(liveDemoSource, 'const handleEarphoneModeReadLanguageSelect = useCallback(', '}, [earphoneModeConversationKey])')
    expect(select).toContain('const pick = { conversationKey: earphoneModeConversationKey, language }')
    expect(select).toContain('setEarphoneModeReadLanguagePick(pick)')
    // A reopened room has no React state left: the pick also goes to the
    // in-memory session store (cleared on every on/off edge), never to storage.
    expect(select).toContain('writeEarphoneModeSessionPick(pick)')
    expect(select).not.toMatch(/localStorage|sessionStorage|fetch\(/)
    const readLanguage = between(liveDemoSource, 'const earphoneModeReadLanguage = resolveEarphoneModeReadLanguage({', '})')
    expect(readLanguage).toContain('pick: earphoneModeReadLanguagePick ?? readEarphoneModeSessionPick(earphoneModeConversationKey),')
    expect(readLanguage).toContain('display: earphoneModeDisplay,')
    const snapshot = between(liveDemoSource, 'const earphoneAutoReadSnapshot = useMemo<EarphoneAutoReadSnapshot>(() => ({', '}), [')
    expect(snapshot).toContain('readLanguage: earphoneModeReadLanguage,')
    expect(snapshot).toContain('languageOrder: normalizedDisplayLanguageOptions,')
    // The default comes from what every bubble row receives.
    const display = between(liveDemoSource, 'const earphoneModeDisplay = useMemo<EarphoneModeDisplayContext>(() => ({', '}), [')
    expect(display).toContain('defaultDisplayLanguage: resolvedDefaultDisplayLanguage,')
    expect(display).toContain('languageOrder: normalizedDisplayLanguageOptions,')
    // The only thing earphone mode ever stores is the on/off toggle.
    expect(logicSource.match(/setItem\(/g)).toHaveLength(1)
  })

  it('captures device audio only as a per-session pick made in the notice', () => {
    // Offered only where supported: shell capability + the server switch.
    const notice = between(liveDemoSource, '<EarphoneModeNoticeContent', '/>')
    expect(notice).toContain('captureSource={nativeDeviceAudioSupported && !speakerModeOnSpeaker && !trialSpeechLength ? sttCaptureSourcePick : undefined}')
    expect(notice).toContain('onSelectCaptureSource={setSttCaptureSourcePick}')
    expect(notice).toContain('deviceAudioViaBroadcast={isLikelyIOSPlatform()}')
    // What the session captures: shell support + earphone mode on + the pick.
    const effective = between(liveDemoSource, 'const sttCaptureSource = resolveEffectiveSttCaptureSource({', '})')
    expect(effective).toContain('supported: nativeDeviceAudioSupported && !speakerModeOnSpeaker && !voiceTalkState.joined && !trialSpeechLength,')
    expect(effective).toContain('earphoneModeEnabled,')
    expect(effective).toContain('pick: sttCaptureSourcePick,')
    expect(liveDemoSource).toContain('captureSource: sttCaptureSource,')
    // Every earphone-mode edge puts the next session back on the default: microphone + device audio.
    const reset = between(liveDemoSource, 'useEffect(() => subscribeEarphoneModePreference(() => {', '}), [])')
    expect(reset).toContain("setSttCaptureSourcePick('device_audio')")
    // A source change ends the running session; it never swaps under it.
    const stop = between(liveDemoSource, 'const appliedSttCaptureSourceRef = useRef(sttCaptureSource)', '}, [handleStopRecording, isSttSessionRunning, sttCaptureSource])')
    expect(stop).toContain('if (appliedSttCaptureSourceRef.current === sttCaptureSource) return')
    expect(stop).toContain('if (isSttSessionRunning) void handleStopRecording()')
    // The pick is never persisted.
    const store = readFileSync(new URL('../../lib/native-device-audio.ts', import.meta.url), 'utf8')
    expect(store).not.toMatch(/localStorage|sessionStorage|setItem\(/)
  })

  it('withdraws device audio when the server switch turns it off for this platform', () => {
    // The shell capability alone does not decide: the server switch must agree.
    expect(liveDemoSource).toContain('const deviceAudioCaptureSwitch = useDeviceAudioCaptureSwitch()')
    const supported = between(liveDemoSource, 'const nativeDeviceAudioSupported = resolveNativeDeviceAudioSupported({', '})')
    expect(supported).toContain('shellCapable: nativeDeviceAudioCapable,')
    expect(supported).toContain('serverSwitch: deviceAudioCaptureSwitch,')
    expect(supported).toContain('isIOS: isLikelyIOSPlatform(),')
    // The root layout reads the env on each request (never a NEXT_PUBLIC_
    // build-time inline) and hands it to every page.
    const rootLayout = between(layoutSource, 'export default async function RootLayout', '\n}\n')
    expect(rootLayout).toContain('const deviceAudioCaptureSwitch = resolveDeviceAudioCaptureSwitch();')
    expect(rootLayout).toContain('<DeviceAudioCaptureSwitchProvider value={deviceAudioCaptureSwitch}>')
    expect(layoutSource).not.toContain('NEXT_PUBLIC_DEVICE_AUDIO')
  })

  it('offers the display-language page list, with the same rows, in the notice', () => {
    const notice = between(liveDemoSource, '<EarphoneModeNoticeContent', '/>')
    expect(notice).toContain('languages={normalizedDisplayLanguageOptions}')
    expect(notice).toContain('readLanguage={earphoneModeReadLanguage}')
    expect(notice).toContain('onSelectReadLanguage={handleEarphoneModeReadLanguageSelect}')
    const page = between(liveDemoSource, "open={menuOpen && menuScreen === 'display-language'}", '</SlideSurface>')
    expect(page).toContain('{normalizedDisplayLanguageOptions.map((language) => (')
    expect(page).toContain('<LanguageRadioOption')
    expect(page).toContain('label={getSttLanguageDisplayName(language, uiLocale) || language}')
    expect(page).toContain('selected={resolvedDefaultDisplayLanguage === language}')
    expect(noticeSource).toContain('<LanguageRadioOption')
    expect(noticeSource).toContain('label={getSttLanguageDisplayName(language, uiLocale) || language}')
  })

  it('lets a manual tap interrupt auto playback without clearing the auto queue', () => {
    const manual = between(liveDemoSource, 'const handlePlayBubbleTts = useCallback(async (', 'const handlePlayOriginalBubbleTts')
    expect(manual).toContain('manualTtsPendingSeqRef.current = requestSeq')
    expect(manual).toContain('earphoneAutoReadControllerRef.current?.consumePlaybackKey(target.playbackKey)')
    expect(manual).toContain('scheduleEarphoneAutoReadPump()')
  })

  it('puts the earphone row between the photo row and the voice-mode row', () => {
    const menu = between(composerSource, '{open && !chosen && createPortal', 'document.body,')
    const photoIndex = menu.indexOf('copy.choose')
    const earphoneIndex = menu.indexOf('data-qa="live-demo-earphone-mode-menu-item"')
    const voiceIndex = menu.indexOf('copy.switchToVoiceMode')
    expect(photoIndex).toBeGreaterThanOrEqual(0)
    expect(earphoneIndex).toBeGreaterThan(photoIndex)
    expect(voiceIndex).toBeGreaterThan(earphoneIndex)
    expect(menu).toContain('aria-pressed={earphoneMode.enabled}')
    expect(composerSource).toContain('{onCloseKeyboard && earphoneMode?.enabled && (')
  })

  it('turns the system echo canceller on only while speaker mode is reading aloud or a call is on', () => {
    expect(liveDemoSource).toContain('const speakerModeAecEnabled = speakerModeOnSpeaker && earphoneModeGate.autoReadActive')
    expect(liveDemoSource).toContain('enableAec: aecEnabled || speakerModeAecEnabled || voiceTalkState.joined,')
    // The persisted account preference still follows the user's own setting.
    expect(liveDemoSource).toContain('echoAllowed: !aecEnabled,')
  })

  it('shows the read language flag on the mode icon and in the menu row only while the mode is on', () => {
    expect(liveDemoSource).toContain('{isEarphoneModeOn && earphoneModeReadLanguage && (')
    expect(liveDemoSource).toContain('data-earphone-mode-read-language-flag={earphoneModeReadLanguage}')
    expect(liveDemoSource).toContain('readLanguage: earphoneModeEnabled ? earphoneModeReadLanguage : null,')
    expect(composerSource).toContain('earphoneMode.enabled && earphoneMode.readLanguage && (')
  })

  it('names it speaker mode without earphones and earphone mode with them (2.3.2+)', () => {
    expect(liveDemoSource).toContain('const speakerModeOnSpeaker = speakerMode && !nativeAudioRoute.earphonesConnected')
    expect(liveDemoSource).toContain('speakerModeOnSpeaker ? { ...earphoneModeBaseCopy, label: earphoneModeBaseCopy.speakerLabel } : earphoneModeBaseCopy')
    expect(liveDemoSource).toContain('{speakerModeOnSpeaker ? <Volume2 size={VOICE_MODE_SIDE_ICON_SIZE_PX} strokeWidth={2} /> : <Headphones size={VOICE_MODE_SIDE_ICON_SIZE_PX} strokeWidth={2} />}')
  })

  it('asks about screen recording only with earphones in, and never switches to it unasked', () => {
    const toggle = between(liveDemoSource, 'const handleEarphoneModeToggle = useCallback(() => {', '}, [primeAudioPlayback])')
    expect(toggle).toContain("if (toggle.nextEnabled && isSpeakerModeClient() && !getNativeAudioRouteSnapshot().earphonesConnected) {")
    expect(toggle).toContain("setSttCaptureSourcePick('microphone')")
  })
})
