/**
 * The few runtime services rooms need, typed without DOM or Node lib types so the same code runs in
 * Node (the server) and in a browser or WebView (a phone hosting a LAN game).
 */

type Handle = unknown;

interface Runtime {
  setTimeout(fn: () => void, ms: number): Handle;
  clearTimeout(h: Handle): void;
  setInterval(fn: () => void, ms: number): Handle;
  clearInterval(h: Handle): void;
  crypto: { getRandomValues<T extends Uint8Array | Uint32Array>(a: T): T };
}

const rt = globalThis as unknown as Runtime;

export const timers = {
  setTimeout: (fn: () => void, ms: number): Handle => rt.setTimeout(fn, ms),
  clearTimeout: (h: Handle) => rt.clearTimeout(h),
  /** An interval that never keeps a Node process alive on its own. */
  setInterval: (fn: () => void, ms: number): Handle => {
    const h = rt.setInterval(fn, ms);
    (h as { unref?: () => void }).unref?.();
    return h;
  },
  clearInterval: (h: Handle) => rt.clearInterval(h),
};

/** `bytes` cryptographically random bytes, as hex. */
export function randomHex(bytes: number): string {
  const buf = rt.crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** A cryptographically random integer in [0, n). */
export function randomIndex(n: number): number {
  const limit = Math.floor(0x1_0000_0000 / n) * n; // reject the biased tail
  const buf = new Uint32Array(1);
  do rt.crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return buf[0] % n;
}
