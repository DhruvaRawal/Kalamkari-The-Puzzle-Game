import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';

/**
 * A dialog over a dimmed backdrop. Tapping the backdrop or pressing Escape calls onCancel.
 * Only a press that starts and ends on the backdrop counts: on phones, the tap that opened the
 * dialog is followed by a click at the same spot, which must not close it again.
 */
export function Modal(props: { labelledBy: string; onCancel: () => void; class?: string; children: ComponentChildren }) {
  const pressedBackdrop = useRef(false);
  return (
    <div
      class="modal-backdrop"
      onPointerDown={(e) => (pressedBackdrop.current = e.target === e.currentTarget)}
      onClick={(e) => {
        if (pressedBackdrop.current && e.target === e.currentTarget) props.onCancel();
        pressedBackdrop.current = false;
      }}
    >
      <div
        class={`modal card${props.class ? ` ${props.class}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={props.labelledBy}
        onKeyDown={(e) => e.key === 'Escape' && props.onCancel()}
      >
        {props.children}
      </div>
    </div>
  );
}
