import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';

interface Props {
  title: string;
  children: ReactNode;
  /** Buttons under the body. */
  actions?: ReactNode;
  onClose: () => void;
  /** A busy action keeps the dialog open, so the backdrop and Escape stop closing it. */
  dismissable?: boolean;
  /** Room for two columns, as a match breakdown has. */
  wide?: boolean;
}

/**
 * The one dialog shell: a card over a dimmed page, closed by Escape or a click outside it. Callers
 * bring the body and the buttons, so a confirmation and a breakdown look the same.
 */
export function Modal({ title, children, actions, onClose, dismissable = true, wide = false }: Props) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dismissable) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, dismissable]);

  return createPortal(
    <div
      className="modal"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onPointerDown={(event) => {
        if (dismissable && event.target === event.currentTarget) onClose();
      }}
    >
      <div className={wide ? 'modal__card modal__card--wide' : 'modal__card'}>
        <h2 className="modal__title">{title}</h2>
        <div className="modal__body">{children}</div>
        {actions ? <div className="modal__actions">{actions}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
