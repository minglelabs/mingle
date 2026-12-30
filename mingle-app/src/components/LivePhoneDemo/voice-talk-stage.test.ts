import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LEGAL_DOCUMENT_LOCALES } from '@/i18n/config'
import { voiceStageCopy } from '@/i18n/voice-stage-copy'
import { resolveVoiceStage, someoneSteppedUp, splitStageSeats, voiceStageTransition } from './voice-talk-stage'
import { voiceStagePromotionRejoins } from './VoiceTalkPanel'

const panelSource = readFileSync(new URL('./VoiceTalkPanel.tsx', import.meta.url), 'utf8')
const controllerSource = readFileSync(new URL('../../server/api/controllers/shared/voice-call-controller.ts', import.meta.url), 'utf8')

const person = (userId: string, role?: string, handRaised = false) => ({ userId, name: userId, image: null, role, handRaised })

describe('voice talk stage: what the panel reads from the call', () => {
  it('has no stage in a chat room: everyone speaks', () => {
    const view = resolveVoiceStage({ participants: [person('a'), person('b')] }, 'a')
    expect(view.enabled).toBe(false)
    expect(view.listeners).toEqual([])
    expect(resolveVoiceStage(null, 'a').enabled).toBe(false)
  })

  it('splits an open room into speakers and listeners, raised hands first', () => {
    const view = resolveVoiceStage({
      stage: { hostUserId: 'host' },
      participants: [person('host', 'speaker'), person('l1', 'listener'), person('l2', 'listener', true)],
    }, 'l1')
    expect(view.enabled).toBe(true)
    expect(view.isHost).toBe(false)
    expect(view.myRole).toBe('listener')
    expect(view.myHandRaised).toBe(false)
    expect(view.listeners.map((listener) => listener.userId)).toEqual(['l2', 'l1'])
    expect(view.listenerIds.has('host')).toBe(false)
  })

  it('knows the host, and someone who is not in the call', () => {
    const call = { stage: { hostUserId: 'host' }, participants: [person('host', 'speaker')] }
    expect(resolveVoiceStage(call, 'host')).toMatchObject({ isHost: true, myRole: 'speaker' })
    expect(resolveVoiceStage(call, 'visitor')).toMatchObject({ isHost: false, myRole: null })
  })

  it('tells being put on the stage and taken off it apart from joining and leaving', () => {
    expect(voiceStageTransition('listener', 'speaker')).toBe('promoted')
    expect(voiceStageTransition('speaker', 'listener')).toBe('demoted')
    expect(voiceStageTransition(null, 'speaker')).toBeNull()
    expect(voiceStageTransition('listener', null)).toBeNull()
    expect(voiceStageTransition('speaker', 'speaker')).toBeNull()
  })
})

describe('voice talk stage: the panel', () => {
  // Royce's room, 2026-12-25: the operator account listening is not connected, so there is nobody to invite.
  it('does not let the host invite someone who is only shown', () => {
    const view = resolveVoiceStage({ participants: [{ userId: 'op', name: 'Op', image: null, role: 'listener', away: true }], stage: { hostUserId: 'host' } }, 'host')
    expect(view.listeners[0].away).toBe(true)
    expect(readFileSync(new URL('./VoiceListenerItem.tsx', import.meta.url), 'utf8')).toContain('const canInvite = props.isHost && !props.isMe && !listener.away')
  })

  // Owner, 2026-12-30: back in the room, the person stood on the stage for a moment.
  it('takes somebody the call does not name yet for a listener, never for a speaker', () => {
    const view = resolveVoiceStage({ stage: { hostUserId: 'host' }, participants: [person('host', 'speaker'), person('mina', 'speaker'), person('ken', 'listener')] }, 'host')
    const seat = (userId: string) => ({ userId, name: userId, image: null, isLocal: userId === 'host' })
    const split = splitStageSeats(view, ['host', 'mina', 'ken', 'back'].map(seat), 'host')
    expect(split.onStage.map((one) => one.userId)).toEqual(['host', 'mina'])
    expect(split.listeners.map((one) => [one.userId, one.away === true])).toEqual([['ken', false], ['back', true]])
    // The host is on the stage even before the call says so; a chat room's call has no audience.
    expect(splitStageSeats(resolveVoiceStage({ stage: { hostUserId: 'host' }, participants: [] }, 'host'), [seat('host')], 'host').onStage).toHaveLength(1)
    expect(splitStageSeats(resolveVoiceStage({ participants: [] }, 'host'), [seat('a'), seat('b')], null)).toMatchObject({ onStage: [{ userId: 'a' }, { userId: 'b' }], listeners: [] })
  })

  it('draws only the speakers on the seats, and the listeners in their own row', () => {
    expect(panelSource).toContain('visibleVoiceTalkSeats(stageSeats, MAX_SEATS)')
    expect(panelSource).toContain('data-qa="voice-stage-listeners"')
  })

  it('gives a listener the raise-hand button where a speaker has the mic', () => {
    expect(panelSource).toContain("{stage.enabled && stage.myRole === 'listener' ? (")
    expect(panelSource).toContain("stageAct(stage.myHandRaised ? 'lower' : 'raise')")
  })

  it('lets the host put a listener on the stage and take a speaker off it', () => {
    expect(panelSource).toContain("stageAct('invite', userId)")
    expect(panelSource).toContain("stageAct('remove', s.userId)")
    expect(panelSource).toContain('stage.enabled && stage.isHost && s && s.userId !== viewerUserId')
  })

  it('asks an invited listener instead of putting them on the stage', () => {
    const listeners = [{ userId: 'me', name: 'Me', image: null, role: 'listener', invited: true }, { userId: 'ken', name: 'Ken', image: null, role: 'listener' }]
    const mine = resolveVoiceStage({ participants: listeners, stage: { hostUserId: 'host' } }, 'me')
    expect(mine.myInvited).toBe(true)
    expect(mine.listeners.map((listener) => listener.invited)).toEqual([true, false])
    expect(resolveVoiceStage({ participants: listeners, stage: { hostUserId: 'host' } }, 'ken').myInvited).toBe(false)
    expect(resolveVoiceStage({ participants: [{ userId: 'me', name: 'Me', image: null, role: 'speaker', invited: true }], stage: { hostUserId: 'host' } }, 'me').myInvited).toBe(false)
    expect(panelSource).toContain('data-qa="voice-stage-invite-dialog"')
    expect(panelSource).toContain("stageAct(yes ? 'accept_invite' : 'decline_invite')")
    // In the voice room and in an open chat room's panel.
    expect(panelSource.split('{stageInviteDialog}').length - 1).toBe(2)
  })

  it('tells the host what came of an invitation, and who raised a hand', () => {
    const stage = resolveVoiceStage({ participants: [
      { userId: 'no', name: 'No', image: null, role: 'listener', inviteResult: 'declined' },
      { userId: 'up', name: 'Up', image: null, role: 'listener', handRaised: true },
    ], stage: { hostUserId: 'host' } }, 'host')
    expect(stage.listeners.map((listener) => [listener.userId, listener.inviteResult])).toEqual([['up', undefined], ['no', 'declined']])
    expect(controllerSource).toContain('viewerUserId === stage.hostUserId ? stageInviteResult(')
    expect(panelSource).toContain('stageCopy.wantsUp(nameOfListener(handUp))')
  })

  it('lets someone the host put on the stage step off it', () => {
    expect(panelSource).toContain("stage.enabled && joined && stage.myRole === 'speaker' && !stage.isHost")
    expect(panelSource).toContain("stageAct('step_down')")
  })

  it('stays in the call when put on the stage; only an app that cannot get the right to talk there joins again', () => {
    // Apps from the 2026-12-11 build report whether they may send their voice.
    expect(voiceStagePromotionRejoins({ canPublish: false })).toBe(false)
    expect(voiceStagePromotionRejoins({ canPublish: true })).toBe(false)
    // Older apps do not: they joined with a listener's pass and need a new one.
    expect(voiceStagePromotionRejoins({})).toBe(true)
    expect(voiceStagePromotionRejoins(null)).toBe(true)

    const promoted = panelSource.slice(panelSource.indexOf("if (change === 'promoted') {"), panelSource.indexOf("if (change === 'demoted')"))
    expect(promoted).toContain('if (voiceStagePromotionRejoins(roomRef.current)) {\n        rejoin()')
    // Staying: the mic goes on, and nothing is closed.
    const staying = promoted.slice(promoted.indexOf('} else {'))
    expect(staying).toContain('onListenOnlyChange?.(false)')
    expect(staying.indexOf('onListenOnlyChange?.(false)')).toBeLessThan(staying.indexOf('window.setTimeout'))
    // The right never came (the media server could not be reached): join again after all.
    expect(staying).toContain("if (roomRef.current?.canPublish !== false) return\n          rejoin()")
    expect(staying).toContain('}, STAGE_RIGHT_WAIT_MS)')
    // Joining again is what it was: leave, then join a moment later.
    expect(promoted).toContain("const rejoin = () => {\n        post({ type: 'native_voice_close' })")
    expect(panelSource).toContain("if (change === 'demoted') onListenOnlyChange?.(true)")
  })

  it('has a stage only for an open room, and takes the voice away on the media server', () => {
    expect(controllerSource).toContain('if (!channel?.isPublic) return null;')
    // Royce is the host of Royce's room; any other open room's host is who made it.
    expect(controllerSource).toContain('return royce ? { hostUserId: royce, alwaysOn: true } : { hostUserId: channel.ownerUserId };')
    expect(controllerSource).toContain('canPublish: self?.role !== "listener",')
    expect(controllerSource).toContain('canPublish: result.changed.role === "speaker"')
  })

  it('has its words in all 15 languages', () => {
    for (const locale of LEGAL_DOCUMENT_LOCALES) {
      for (const value of Object.values(voiceStageCopy(locale))) expect(value).toBeTruthy()
      for (const key of ['inviteTitle', 'inviteDeclined', 'inviteMissed', 'wantsUp'] as const) expect(voiceStageCopy(locale)[key]('Mina')).toContain('Mina')
    }
    expect(voiceStageCopy('ko').raiseHand).toBe('손들기')
    // The count is the stage's, not the people in the talk's.
    expect(voiceStageCopy('ko').onStage(2)).toBe('스테이지 · 2/8')
    expect(panelSource.split('stageCopy.onStage(').length - 1).toBe(2)
  })
})

describe('a folded stage opens when someone steps onto it (owner, 2026-12-12)', () => {
  it('opens for a speaker who was not on the stage at the last read', () => {
    expect(someoneSteppedUp(new Set(['host']), ['host', 'mina'])).toBe(true)
    expect(someoneSteppedUp(new Set(), ['mina'])).toBe(true)
  })

  it('opens nothing on the first read of a room, for the same speakers, or when one leaves', () => {
    expect(someoneSteppedUp(null, ['host', 'mina'])).toBe(false)
    expect(someoneSteppedUp(new Set(['host', 'mina']), ['mina', 'host'])).toBe(false)
    expect(someoneSteppedUp(new Set(['host', 'mina']), ['host'])).toBe(false)
    expect(someoneSteppedUp(new Set(['host']), [])).toBe(false)
  })

  it('is wired to the voice room stage of the panel, read per room', () => {
    expect(panelSource).toContain('if (someoneSteppedUp(previous, ids)) setFolded(false)')
    expect(panelSource).toContain("stageSpeakerIdsRef.current?.conversationId === conversationId ? stageSpeakerIdsRef.current.ids : null")
    expect(panelSource).toContain("const stageSpeakerKey = stageSeats.map((seat) => seat.userId).join('|')")
  })
})

describe('the stage starts unfolded each time the room is opened (owner, 2026-12-12)', () => {
  it('unfolds when the room screen comes on screen and when the room changes', () => {
    expect(panelSource).toContain("if (props.screenVisible !== false) setFolded(false)")
    expect(panelSource).toContain('}, [conversationId, props.screenVisible])')
    const demoSource = readFileSync(new URL('./LivePhoneDemo.tsx', import.meta.url), 'utf8')
    expect(demoSource).toContain('screenVisible={isVisible}')
  })
})

describe('a voice room shows its stage however it was opened (2026-12-12)', () => {
  // From the floating call card, a voice room came up as a chat room's voice
  // talk panel: the room knew it was a voice room only from the voice-room tab
  // or once its menu was opened. The chat list's summary already says so.
  const demoSource = readFileSync(new URL('./LivePhoneDemo.tsx', import.meta.url), 'utf8')
  const homeSource = readFileSync(new URL('../mingle-home.tsx', import.meta.url), 'utf8')
  const listSource = readFileSync(new URL('../conversation-list.tsx', import.meta.url), 'utf8')

  it('passes the summary from the chat list through to the room screen', () => {
    expect(listSource).toContain('initialIsVoiceRoom={conversation.isPublic === true && conversation.isVoiceRoom === true}')
    expect(listSource).toContain('initialIsDuoCall={conversation.isDuoCall === true}')
    expect(homeSource).toContain('initialIsVoiceRoom={props.initialIsVoiceRoom}')
    expect(homeSource).toContain('initialIsDuoCall={props.initialIsDuoCall}')
  })

  it('starts the room as a voice room (or a 1:1 call) from its first render', () => {
    expect(demoSource).toContain('useState<string | null>(initialIsVoiceRoom && conversationId ? conversationId : null)')
    expect(demoSource).toContain('useState<string | null>(initialIsDuoCall && conversationId ? conversationId : null)')
    expect(demoSource).toContain('if (initialIsVoiceRoom && conversationId) setVoiceRoomId(conversationId)')
  })
})
