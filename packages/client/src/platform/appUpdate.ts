import { useEffect, useState } from 'preact/hooks';

/**
 * App updates from Google Play, provided by the Android app and absent on the web (the website is
 * always the latest version, so there is nothing to update).
 *
 * The shell installs `window.kalamkariUpdate` before the game loads.
 */
export interface AppUpdateBridge {
  /** Whether Play has a newer version of the app than this one. False when Play can't tell. */
  check(): Promise<{ available: boolean }>;
  /** Opens Play's update screen; the app restarts on the new version once it is installed. */
  start(): Promise<void>;
}

declare global {
  interface Window {
    kalamkariUpdate?: AppUpdateBridge;
  }
}

// Asked once per launch: the answer doesn't change while the app is open.
let checked: Promise<boolean> | null = null;
const updateAvailable = (): Promise<boolean> => {
  const bridge = window.kalamkariUpdate;
  if (!bridge) return Promise.resolve(false);
  checked ??= bridge.check().then(
    (r) => r.available,
    () => false,
  );
  return checked;
};

export const startAppUpdate = () => void window.kalamkariUpdate?.start().catch(() => {});

/** True once Play reports a newer version of the app. Always false on the web. */
export function useUpdateAvailable(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let live = true;
    void updateAvailable().then((a) => live && setAvailable(a));
    return () => {
      live = false;
    };
  }, []);
  return available;
}
