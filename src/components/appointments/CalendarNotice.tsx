import { useEffect, useRef } from 'react';
import type { Notice } from '../../application/useCalendarAction';

/** The outcome of the last change. Takes focus, because the control that caused it may be gone. */
export function CalendarNotice({ notice }: { notice: Notice | null }) {
  const box = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (notice) box.current?.focus();
  }, [notice]);
  if (!notice) return null;
  const error = notice.kind === 'error';
  return (
    <p
      ref={box}
      tabIndex={-1}
      role={error ? 'alert' : 'status'}
      className={error ? 'message message-error' : 'message message-success'}
    >
      {notice.text}
    </p>
  );
}

/** A failed read, with the way out. Data already on screen can stay below it. */
export function LoadProblem({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div role="alert" className="message message-error load-problem">
      <p>{text}</p>
      <button type="button" className="button secondary" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}
