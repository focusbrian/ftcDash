import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';

interface Props {
  /** Names the dialog for assistive tech, e.g. `Team 6584`. */
  label: string;
  children: ReactNode;
  onClose: () => void;
}

/**
 * A team's page opened over the dashboard: most of the window, with the page itself scrolling inside
 * the sheet. Escape or a click on the backdrop closes it, leaving the dashboard behind untouched.
 */
export function TeamModal({ label, children, onClose }: Props) {
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // A fresh team starts at the top of its own page, not wherever the last one was left.
  useEffect(() => {
    sheet.current?.scrollTo({ top: 0 });
  }, []);

  return createPortal(
    <div
      className="team-modal"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="team-modal__sheet" ref={sheet}>
        {children}
      </div>
    </div>,
    document.body,
  );
}
