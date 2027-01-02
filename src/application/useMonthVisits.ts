import { useCallback } from 'react';
import type { AppointmentClient, View, Visit } from '../api/appointments';
import { ApiProblemError } from '../api/errors';
import { monthIntervals } from '../domain/clinicTime';
import { useRefreshable } from './useRefreshable';

export interface MonthVisits {
  entries: Visit[];
  /** Whether each half (before the 16th, from the 16th) could be loaded. */
  loaded: [boolean, boolean];
  /** Set when a half is missing. Its days are unknown, not empty. */
  problem?: string;
}

/** Reads a clinic month in two requests, because the API answers at most 31 days at a time. */
export async function loadMonth(
  client: Pick<AppointmentClient, 'list'>,
  view: View,
  month: string,
  specialty: string,
): Promise<MonthVisits> {
  const halves = await Promise.allSettled(
    monthIntervals(month).map(({ from, to }) => client.list(view, from, to, specialty)),
  );
  const rows = new Map<string, Visit>();
  let problem: string | undefined;
  for (const half of halves) {
    if (half.status === 'fulfilled')
      for (const row of half.value.entries) rows.set(row.appointmentId ?? row.slotId, row);
    else if (half.reason instanceof ApiProblemError && [401, 403].includes(half.reason.status))
      throw half.reason;
    else
      problem ??=
        half.reason instanceof Error ? half.reason.message : 'The calendar is unavailable.';
  }
  return {
    entries: [...rows.values()].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
    loaded: [halves[0].status === 'fulfilled', halves[1].status === 'fulfilled'],
    problem,
  };
}

export function useMonthVisits(
  client: AppointmentClient,
  view: View,
  month: string,
  specialty = '',
) {
  const load = useCallback(
    () => loadMonth(client, view, month, specialty),
    [client, view, month, specialty],
  );
  return useRefreshable(load, `calendar:${view}:${month}:${specialty}`);
}
