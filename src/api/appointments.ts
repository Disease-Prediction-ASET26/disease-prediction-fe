import { createContext } from 'react';
import { NetworkError } from './errors';
import { toProblemError } from './problem';

export interface Visit {
  slotId: string;
  startsAt: string;
  doctorName: string;
  specialty: string;
  address: string;
  appointmentId?: string | null;
  patientName?: string | null;
  cancelledAt?: string | null;
  cancelledBy?: string | null;
}
interface Calendar {
  clinic?: string | null;
  entries: Visit[];
}
export type View = 'appointments' | 'availability' | 'doctor/schedule';

function isVisit(value: unknown): value is Visit {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<Visit>;
  return (
    typeof row.slotId === 'string' &&
    typeof row.startsAt === 'string' &&
    Number.isFinite(Date.parse(row.startsAt)) &&
    typeof row.doctorName === 'string' &&
    typeof row.specialty === 'string' &&
    typeof row.address === 'string' &&
    [row.appointmentId, row.patientName, row.cancelledAt, row.cancelledBy].every(
      (v) => v == null || typeof v === 'string',
    )
  );
}

export class AppointmentClient {
  constructor(
    private readonly send: typeof fetch,
    private readonly base: string,
  ) {}
  private async request(path: string, method = 'GET', body?: unknown): Promise<unknown> {
    let res: Response;
    try {
      res = await this.send(this.base + '/api/' + path, {
        method,
        cache: 'no-store',
        ...(body
          ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
          : {}),
      });
    } catch {
      throw new NetworkError('Connection lost. Please retry.');
    }
    if (res.status >= 400 && res.status < 500) throw await toProblemError(res);
    if (!res.ok) throw new NetworkError('The calendar is unavailable. Please retry.');
    if (res.status === 204) return;
    return res.json().catch(() => null);
  }
  async list(view: View, from: string, to: string, specialty: string): Promise<Calendar> {
    const params = new URLSearchParams({ from, to });
    if (view === 'availability' && specialty) params.set('specialty', specialty);
    const data = (await this.request(view + '?' + params)) as Partial<Calendar> | null;
    if (
      !data ||
      (data.clinic != null && typeof data.clinic !== 'string') ||
      !Array.isArray(data.entries) ||
      !data.entries.every(isVisit)
    )
      throw new NetworkError('Unable to read the calendar.');
    return { clinic: data.clinic, entries: data.entries };
  }
  private async save(path: string, body?: unknown) {
    const data = await this.request(path, 'POST', body);
    if (!isVisit(data)) throw new NetworkError('Unable to confirm this change. Please retry.');
    return data;
  }
  publish(startsAt: string) {
    return this.save('doctor/slots', { startsAt });
  }
  book(slotId: string, requestId: string) {
    return this.save('appointments', { slotId, requestId });
  }
  cancel(id: string) {
    return this.save('appointments/' + encodeURIComponent(id) + '/cancel');
  }
  withdraw(id: string) {
    return this.request('doctor/slots/' + encodeURIComponent(id), 'DELETE');
  }
}
export const AppointmentContext = createContext<AppointmentClient | null>(null);
