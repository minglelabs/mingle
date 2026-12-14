import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const liveDemo = read('../../components/LivePhoneDemo/LivePhoneDemo.tsx')
const prompts = read('../../components/LivePhoneDemo/HashRushRoomPrompts.tsx')
const bubble = read('../../components/LivePhoneDemo/ChatBubble.tsx')
const layer = read('./HashRushRoomLayer.tsx')
const game = read('./HashRushGame.tsx')
const controller = read('../../server/api/controllers/shared/hash-rush-controller.ts')

describe('hash rush started from the room, like a voice talk', () => {
  it('the first join leaves "<name> started Hash Rush" in the room, with a Join button', () => {
    expect(controller).toContain('metadata: { hashRush: { sessionId: input.sessionId } }')
    expect(controller).toContain('if (result.started) {')
    expect(bubble).toContain('<HashRushStartedBubble')
    expect(liveDemo).toContain('<HashRushRoomContext.Provider value={hashRushRoom}>')
  })

  it('offers someone else\'s game in a card, hiding the ad banner meanwhile', () => {
    expect(prompts).toContain('data-qa="hash-rush-incoming-decline"')
    expect(prompts).toContain('useNativeBannerSuppression(props.invite !== null)')
    expect(liveDemo).toContain('onDecline={() => setDeclinedHashRushSessionId(hashRushLiveSessionId)}')
  })

  it('tells the server every 15 s while playing, staying in its own game', () => {
    expect(prompts).toContain('postHashRushRoomJoin(conversationId, gameRef.current?.sessionId ?? null)')
    expect(prompts).toContain('HASH_RUSH_CLIENT_HEARTBEAT_MS = 15_000')
  })

  it('has a Quit next to the back pill that asks, then ends the game for this phone', () => {
    expect(game).toContain('data-qa="hash-rush-game-quit"')
    expect(layer).toContain('onQuit={onQuit ? (alone: boolean, endRound?: () => void) => setConfirmQuit({ alone, endRound }) : undefined}')
    // The host, mid-round, can stop it for everybody from the same dialog.
    expect(layer).toContain('data-qa="hash-rush-stop-round"')
    expect(layer).toContain('onClick={() => { const alone = confirmQuit ? confirmQuit.alone : false; setConfirmQuit(null); onQuit(alone) }}')
    // The last one out ends the room's game now.
    // One that never connected cannot say who else is in: it ends too, and a
    // phone still playing brings the game back with its next heartbeat.
    expect(liveDemo).toContain('if (alone === true || othersHere === 0 || othersHere === null) void leaveHashRushRoomGame()')
    const quit = liveDemo.slice(liveDemo.indexOf('const quitHashRushGame = useCallback((alone?: boolean) => {'))
    expect(quit.slice(0, 400)).toContain('setHashRushGameActive(false)')
    expect(quit.slice(0, 400)).toContain('setDeclinedHashRushSessionId(hashRushLiveSessionId)')
    expect(liveDemo).toContain('onQuit={quitHashRushGame}')
  })
})

describe('a lowered game comes back from its room message', () => {
  const bubble = read('../../components/LivePhoneDemo/HashRushStartedBubble.tsx')
  const demo = liveDemo
  it('shows "back to the game" on the card while this phone plays with the game lowered', () => {
    expect(bubble).toContain("state === 'joined' && room?.reopen && room.open === false ? (")
    expect(bubble).toContain('{copy.backToGame}')
    expect(demo).toContain('open: hashRushGameOpen, reopen: () => setHashRushGameOpen(true), quit: () => quitHashRushGame()')
    expect(bubble).toContain('data-qa="hash-rush-message-quit"')
  })
})
