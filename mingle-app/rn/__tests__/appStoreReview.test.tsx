/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import InAppReview from 'react-native-in-app-review';
import App from '../App';

// The page asks for the store's rating sheet with native_store_review_request
// (2.6.4). The shell only passes the ask on: the OS decides whether the sheet
// shows. react-native-in-app-review is mocked in jest.setup.js.

jest.mock('react-native-webview', () => {
  const MockReact = require('react');
  const WebView = MockReact.forwardRef((props: { children?: unknown }, ref: unknown) => {
    MockReact.useImperativeHandle(ref, () => ({
      goBack: jest.fn(),
      injectJavaScript: jest.fn(),
      reload: jest.fn(),
      stopLoading: jest.fn(),
    }));
    return MockReact.createElement('WebView', props, props.children);
  });
  return { WebView };
});

const PAGE_URL = 'https://mingle.example/ko/conversations';
const review = InAppReview as unknown as { isAvailable: jest.Mock; RequestInAppReview: jest.Mock };

async function flushMicrotasks() {
  await ReactTestRenderer.act(async () => {
    for (let index = 0; index < 5; index += 1) {
      await Promise.resolve();
    }
  });
}

describe('App store review bridge', () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    review.isAvailable.mockReset().mockReturnValue(true);
    review.RequestInAppReview.mockReset().mockResolvedValue(true);
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      const [firstArg] = args;
      if (typeof firstArg === 'string') {
        if (firstArg.includes('react-test-renderer is deprecated')) return;
        if (firstArg.includes('The current testing environment is not configured to support act')) return;
      }
      console.warn(...args);
    });
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    jest.useRealTimers();
  });

  async function renderLoadedApp() {
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<App />);
    });
    await flushMicrotasks();
    const created = renderer as unknown as ReactTestRenderer.ReactTestRenderer;
    const webView = created.root.findByType('WebView' as unknown as React.ElementType);
    await ReactTestRenderer.act(async () => {
      webView.props.onLoadEnd({ nativeEvent: { url: PAGE_URL } });
    });
    await flushMicrotasks();
    return { renderer: created, webView };
  }

  async function askForReview(webView: ReactTestRenderer.ReactTestInstance) {
    await ReactTestRenderer.act(async () => {
      webView.props.onMessage({ nativeEvent: { data: JSON.stringify({ type: 'native_store_review_request' }), url: PAGE_URL } });
    });
    await flushMicrotasks();
  }

  it('asks the store for its rating sheet once per request', async () => {
    const { renderer, webView } = await renderLoadedApp();
    expect(review.RequestInAppReview).not.toHaveBeenCalled();

    await askForReview(webView);
    expect(review.RequestInAppReview).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(async () => { renderer.unmount(); });
  });

  it('asks for nothing where the store sheet is not available', async () => {
    review.isAvailable.mockReturnValue(false);
    const { renderer, webView } = await renderLoadedApp();

    await askForReview(webView);
    expect(review.RequestInAppReview).not.toHaveBeenCalled();

    await ReactTestRenderer.act(async () => { renderer.unmount(); });
  });

  it('carries on when the review module throws or the request is refused', async () => {
    const { renderer, webView } = await renderLoadedApp();

    review.RequestInAppReview.mockRejectedValueOnce(new Error('refused'));
    await askForReview(webView);
    review.isAvailable.mockImplementationOnce(() => { throw new Error('no review module in this build'); });
    await askForReview(webView);

    // The shell still takes the next request.
    await askForReview(webView);
    expect(review.RequestInAppReview).toHaveBeenCalledTimes(2);

    await ReactTestRenderer.act(async () => { renderer.unmount(); });
  });
});
