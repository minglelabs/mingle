import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

import type { VoiceController, VoiceControllerDeps, VoiceSnapshot } from '../src/nativeVoice';
import { VoiceRoomHost, type VoiceRoomHostHandle } from '../src/voice/VoiceRoomHost';
import type { VoiceApi } from '../src/voice/voiceApi';
import type { VoiceBridgeEventDetail } from '../src/voice/voiceBridge';

jest.mock('../src/nativeStt', () => ({ setNativeSttVoiceCallActive: jest.fn() }));

// What the host tells the web, as "phase" or "phase:errorKind" (room and status reports left out).
function phases(events: VoiceBridgeEventDetail[]): string[] {
  return events.flatMap((event) => (event.type === 'state' ? [event.errorKind ? `${event.phase}:${event.errorKind}` : event.phase] : []));
}

type FakeController = VoiceController & {
  deps: VoiceControllerDeps;
  status: VoiceSnapshot['status'];
  finishConnect: (joined: boolean) => void;
  failConnect: (error: unknown) => void;
};

function makeFakeController(deps: VoiceControllerDeps): FakeController {
  let resolve!: (joined: boolean) => void;
  let reject!: (error: unknown) => void;
  const held: { status: VoiceSnapshot['status'] } = { status: 'connecting' };
  const controller = {
    deps,
    get status() {
      return held.status;
    },
    set status(next: VoiceSnapshot['status']) {
      held.status = next;
    },
    connect: jest.fn(() => new Promise<boolean>((res, rej) => {
      resolve = res;
      reject = rej;
    })),
    leave: jest.fn().mockResolvedValue(undefined),
    setInterpret: jest.fn().mockResolvedValue(undefined),
    setCallVol: jest.fn(),
    subscribe: jest.fn(() => () => undefined),
    getSnapshot: jest.fn((): VoiceSnapshot => ({ status: held.status, members: [] }) as unknown as VoiceSnapshot),
    finishConnect: (joined: boolean) => {
      if (joined) held.status = 'connected';
      resolve(joined);
    },
    failConnect: (error: unknown) => {
      held.status = 'error';
      reject(error);
    },
  };
  return controller as unknown as FakeController;
}

const api = {
  getStatus: jest.fn().mockResolvedValue({ call: null }),
  requestToken: jest.fn(),
  leave: jest.fn(),
} as unknown as VoiceApi;

async function mountHost() {
  const events: VoiceBridgeEventDetail[] = [];
  const controllers: FakeController[] = [];
  const ref = React.createRef<VoiceRoomHostHandle>();
  await ReactTestRenderer.act(async () => {
    ReactTestRenderer.create(
      <VoiceRoomHost
        ref={ref}
        config={{ baseUrl: 'https://app.test', apiNamespace: 'ios/v2.2.0', primaryLocale: 'ko', myLang: 'ko' }}
        localUserId="me"
        emitToWeb={(detail) => events.push(detail)}
        createApi={() => api}
        createController={((deps: VoiceControllerDeps) => {
          const controller = makeFakeController(deps);
          controllers.push(controller);
          return controller;
        }) as unknown as typeof import('../src/nativeVoice').createVoiceController}
      />,
    );
  });
  const flush = () => ReactTestRenderer.act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  return { host: ref.current!, events, controllers, flush };
}

describe('VoiceRoomHost', () => {
  let consoleErrorSpy: jest.SpyInstance;
  beforeEach(() => {
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      const [first] = args;
      if (typeof first === 'string' && first.includes('react-test-renderer is deprecated')) return;
      // eslint-disable-next-line no-console
      console.warn(...args);
    });
  });
  afterEach(() => consoleErrorSpy.mockRestore());

  it('lets go of a call the media server ended, says it was lost, and joins again when asked', async () => {
    const { host, events, controllers, flush } = await mountHost();
    host.open({ conversationId: 'c1' });
    controllers[0].finishConnect(true);
    await flush();
    expect(phases(events)).toEqual(['connecting', 'connected']);

    // No signal for too long: LiveKit gave up.
    controllers[0].status = 'disconnected';
    controllers[0].deps.onDropped?.({ conversationId: 'c1', takenOver: false });
    expect(phases(events)).toEqual(['connecting', 'connected', 'error:disconnected']);

    // Before: the same room "was already joined", so this did nothing.
    host.open({ conversationId: 'c1' });
    expect(controllers).toHaveLength(2);
    expect(controllers[1].connect).toHaveBeenCalledWith('c1');
    // The lost call was let go of already: nothing left to leave.
    expect(controllers[0].leave).not.toHaveBeenCalled();
  });

  it('just leaves when this account took the call over on another phone', async () => {
    const { host, events, controllers, flush } = await mountHost();
    host.open({ conversationId: 'c1' });
    controllers[0].finishConnect(true);
    await flush();

    controllers[0].deps.onDropped?.({ conversationId: 'c1', takenOver: true });
    expect(phases(events)).toEqual(['connecting', 'connected', 'left']);
  });

  it('says nothing more about a call that was left while it was still joining', async () => {
    const { host, events, controllers, flush } = await mountHost();
    host.open({ conversationId: 'c1' });
    host.close();
    expect(controllers[0].leave).toHaveBeenCalled();
    // The controller stopped its join.
    controllers[0].finishConnect(false);
    await flush();
    // Before: "connected" (or "error") came after "left".
    expect(phases(events)).toEqual(['connecting', 'left']);
  });

  it('does not report the error of a call it already left', async () => {
    const { host, events, controllers, flush } = await mountHost();
    host.open({ conversationId: 'c1' });
    host.close();
    controllers[0].failConnect(new Error('Client initiated disconnect'));
    await flush();
    expect(phases(events)).toEqual(['connecting', 'left']);
  });

  it('joins again over a call that failed and was never let go of', async () => {
    const { host, controllers, flush } = await mountHost();
    host.open({ conversationId: 'c1' });
    controllers[0].finishConnect(true);
    await flush();
    // An app state where the controller is dead but still held.
    controllers[0].status = 'disconnected';

    host.open({ conversationId: 'c1' });
    expect(controllers).toHaveLength(2);
    expect(controllers[0].leave).toHaveBeenCalled();
  });

  it('shows a call that is getting its connection back as still joined when the room is opened', async () => {
    const { host, events, controllers, flush } = await mountHost();
    host.open({ conversationId: 'c1' });
    controllers[0].finishConnect(true);
    await flush();
    controllers[0].status = 'reconnecting';

    host.requestStatus('c1');
    await flush();
    expect(phases(events)).toEqual(['connecting', 'connected', 'connected']);
    host.stopStatus();
  });
});
