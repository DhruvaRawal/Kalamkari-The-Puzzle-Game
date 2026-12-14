import { useEffect, useRef } from 'preact/hooks';
import { Modal } from '../../components/Modal';
import { startAppUpdate } from '../../platform/appUpdate';

/**
 * Offers the new app version from Google Play. `reason` "launch" is the one-time offer when the app
 * opens; "nearby" is shown when the player opens Nearby on an old version, because phones on
 * different versions can't play together.
 */
export function UpdatePrompt(props: { reason: 'launch' | 'nearby'; onLater: () => void }) {
  const updateRef = useRef<HTMLButtonElement>(null);
  useEffect(() => updateRef.current?.focus(), []);
  const nearby = props.reason === 'nearby';
  return (
    <Modal labelledBy="update-title" onCancel={props.onLater}>
      <h2 id="update-title">{nearby ? 'Update to play Nearby' : 'A new version is out'}</h2>
      <p>
        {nearby
          ? 'Nearby games need every phone on the same version of Kalamkari. Update to play with phones that have the new version. Pass & play still works without updating.'
          : 'Update Kalamkari from Google Play to get the latest changes. It only takes a moment, and the app opens again when it is done.'}
      </p>
      <div class="modal-actions">
        <button class="btn btn--ghost" onClick={props.onLater}>
          {nearby ? 'Not now' : 'Update later'}
        </button>
        <button ref={updateRef} class="btn btn--primary" onClick={startAppUpdate}>
          Update now
        </button>
      </div>
    </Modal>
  );
}
