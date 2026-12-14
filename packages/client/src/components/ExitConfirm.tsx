import { useEffect, useRef, useState } from 'preact/hooks';
import { getBackBridge } from '../platform/appExit';
import { app } from '../state/session';
import { useStore } from '../state/store';
import { Modal } from './Modal';

/**
 * In the Android app, Back asks before closing the app; Back again (or Stay) keeps playing.
 * On the web there is no Back bridge and this renders nothing.
 */
export function ExitConfirm() {
  const [open, setOpen] = useState(false);
  const inGame = useStore(app, (s) => !!s.transport);
  const stayRef = useRef<HTMLButtonElement>(null);

  useEffect(() => getBackBridge()?.onBack(() => setOpen((o) => !o)), []);
  useEffect(() => {
    if (open) stayRef.current?.focus();
  }, [open]);

  if (!open) return null;
  const stay = () => setOpen(false);
  return (
    <Modal labelledBy="exit-title" onCancel={stay}>
      <h2 id="exit-title">Close Kalamkari?</h2>
      <p>{inGame ? "You're in a game. Closing the app leaves it." : 'You can come back any time.'}</p>
      <div class="modal-actions">
        <button ref={stayRef} class="btn btn--ghost" onClick={stay}>
          Stay
        </button>
        <button class="btn btn--primary" onClick={() => void getBackBridge()?.exit()}>
          Close app
        </button>
      </div>
    </Modal>
  );
}
