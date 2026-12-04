import { useEffect } from 'preact/hooks';

/**
 * Fullscreen while a game is on, so the phone's status bar (clock, battery, signal) and navigation
 * bar don't take up room. Back (button or swipe) leaves fullscreen; the game carries on.
 *
 * Two ways in:
 * - A native shell (the Android app) installs `window.kalamkariFullscreen` before the game loads.
 *   Android web views ignore the web Fullscreen API, so the app hides the system bars itself and
 *   turns Back into "leave fullscreen" while they are hidden.
 * - In a phone browser, the standard Fullscreen API. The browser already makes Back leave it.
 *   Desktop browsers are left alone: there the status bar isn't in the way, and jumping to
 *   fullscreen would surprise people.
 */
export interface FullscreenBridge {
  /** Hides the status and navigation bars. Back then leaves fullscreen instead of closing the app. */
  enter(): Promise<void>;
  exit(): Promise<void>;
}

declare global {
  interface Window {
    kalamkariFullscreen?: FullscreenBridge;
  }
}

const native = () => window.kalamkariFullscreen;
const isTouchDevice = () => window.matchMedia?.('(pointer: coarse)').matches ?? false;
const webSupported = () => !!document.documentElement.requestFullscreen && document.fullscreenEnabled !== false;
/** Lets the page keep its top bar clear of the camera hole and rounded corners (theme.css --edge-*). */
const markFullscreen = (on: boolean) => document.documentElement.classList.toggle('is-fullscreen', on);

/**
 * Goes fullscreen for the game (once the player first touches the screen, if the browser needs a
 * tap first) and leaves it when the game screen closes. If the player leaves fullscreen with Back,
 * it stays off until the next game.
 */
export function useGameFullscreen(): void {
  useEffect(() => {
    const bridge = native();
    if (bridge) {
      void bridge.enter().then(() => markFullscreen(true), () => {});
      return () => {
        markFullscreen(false);
        void bridge.exit().catch(() => {});
      };
    }
    if (!isTouchDevice() || !webSupported()) return;

    let wanted = true;
    let entered = false;
    const tryEnter = () => {
      if (!wanted || document.fullscreenElement) return;
      document.documentElement
        .requestFullscreen({ navigationUI: 'hide' })
        .then(() => {
          entered = true;
        })
        .catch(() => {
          /* needs a tap first: the next one tries again */
        });
    };
    const onChange = () => {
      markFullscreen(!!document.fullscreenElement);
      // Left with Back (or the browser's own control): respect it for the rest of this game.
      if (!document.fullscreenElement && entered) {
        wanted = false;
        stopListening();
      }
    };
    const onTap = () => tryEnter();
    const stopListening = () => window.removeEventListener('pointerup', onTap, true);

    // Starting a game is a tap, so this usually works at once; otherwise wait for the next tap.
    tryEnter();
    window.addEventListener('pointerup', onTap, true);
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      wanted = false;
      stopListening();
      document.removeEventListener('fullscreenchange', onChange);
      markFullscreen(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);
}
