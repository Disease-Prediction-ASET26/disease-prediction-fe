import { useCallback, useState } from 'react';

export interface Notice {
  kind: 'success' | 'error';
  text: string;
}

/** One change at a time, with one message about how it went. */
export function useCalendarAction(initial: Notice | null = null) {
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState(initial);
  const run = useCallback(async (change: () => Promise<Notice | null>) => {
    setPending(true);
    setNotice(null);
    try {
      setNotice(await change());
    } catch (cause) {
      setNotice({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Unable to update the calendar.',
      });
    } finally {
      setPending(false);
    }
  }, []);
  return { pending, notice, setNotice, run };
}
