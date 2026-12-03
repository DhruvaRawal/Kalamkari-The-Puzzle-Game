import { useEffect, useRef } from 'preact/hooks';
import { Modal } from '../../components/Modal';
import type { Transport } from '../../state/transport/Transport';
import { WebSocketTransport } from '../../state/transport/WebSocketTransport';

/** What leaving means here, in the player's words. */
function consequence(transport: Transport): string {
  if (transport.kind === 'local') return 'This ends the game for everyone playing on this device.';
  if (transport instanceof WebSocketTransport && transport.hosting) return "You're hosting, so the game ends for everyone.";
  return "The game carries on without you, and your turns are skipped. You can't rejoin it.";
}

/** Asks before leaving a game in progress. Staying is the default (focused) choice. */
export function LeaveConfirm(props: { transport: Transport; onLeave: () => void; onStay: () => void }) {
  const stayRef = useRef<HTMLButtonElement>(null);
  useEffect(() => stayRef.current?.focus(), []);
  return (
    <Modal labelledBy="leave-title" onCancel={props.onStay}>
      <h2 id="leave-title">Leave this game?</h2>
      <p>{consequence(props.transport)}</p>
      <div class="modal-actions">
        <button ref={stayRef} class="btn btn--ghost" onClick={props.onStay}>
          Keep playing
        </button>
        <button class="btn btn--primary" onClick={props.onLeave}>
          Leave game
        </button>
      </div>
    </Modal>
  );
}
