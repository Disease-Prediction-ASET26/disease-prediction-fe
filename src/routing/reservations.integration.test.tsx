import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import type { Visit } from '../api/appointments';
import { clinicTimes, clockLabel } from '../domain/clinicTime';
import { patientProfile } from '../test/mocks/fixtures';
import { backend } from '../test/mocks/handlers';
import { server } from '../test/mocks/server';
import { renderApp, renderAppAt } from '../test/renderRouter';
import { PATHS } from './paths';

/** Publishing and booking through the real routes and HTTP client. It is Monday 1 February 2027. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-01T06:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

const at = (day: string, clock: string) =>
  clinicTimes(day).find((start) => clockLabel(start) === clock) ?? '';
let ids = 0;
const slot = (startsAt: string, rest: Partial<Visit> = {}): Visit => ({
  slotId: `slot-${ids++}`,
  startsAt,
  doctorId: 'doctor-1',
  doctorName: 'Dr Ana Ionescu',
  specialty: 'Neurology',
  address: 'Demo Clinic Copou, Strada Exemplu 1, Iași (fictional)',
  ...rest,
});
const inRange = (rows: Visit[], url: URL) =>
  rows.filter(
    ({ startsAt }) =>
      Date.parse(startsAt) >= Date.parse(url.searchParams.get('from') ?? '') &&
      Date.parse(startsAt) < Date.parse(url.searchParams.get('to') ?? ''),
  );
const day = (name: RegExp) => screen.getByRole('button', { name });
const summary = (text: string) => screen.findByText(text);

describe('patient search', () => {
  let open: Visit[];
  let requests: URL[];
  beforeEach(() => {
    open = [
      slot(at('2027-02-06', '09:00')),
      slot(at('2027-02-06', '09:30')),
      slot(at('2027-02-09', '10:00')),
      slot(at('2027-02-14', '11:00')),
      slot(at('2027-02-16', '00:00')),
      slot(at('2027-02-20', '12:00'), { specialty: 'Cardiology' }),
    ];
    requests = [];
    server.use(
      http.get('*/api/availability', ({ request }) => {
        const url = new URL(request.url);
        requests.push(url);
        const specialty = url.searchParams.get('specialty');
        return HttpResponse.json({
          entries: inRange(open, url).filter((r) => !specialty || r.specialty === specialty),
        });
      }),
      http.get('*/api/appointments', () => HttpResponse.json({ entries: [] })),
    );
  });
  async function search() {
    renderAppAt(PATHS.appointments);
    await userEvent.click(screen.getByRole('button', { name: 'Find a specialist' }));
  }

  it('counts the whole month and narrows it to several dates without new requests', async () => {
    await search();
    await summary('February 2027: 6 open times');
    expect(
      requests.map((url) => [url.searchParams.get('from'), url.searchParams.get('to')]),
    ).toEqual([
      ['2027-01-31T22:00:00.000Z', '2027-02-15T22:00:00.000Z'],
      ['2027-02-15T22:00:00.000Z', '2027-02-28T22:00:00.000Z'],
    ]);
    await userEvent.click(day(/^Saturday 6 February 2027, 2 open times/));
    await userEvent.click(day(/^Tuesday 9 February 2027, 1 open time/));
    await userEvent.click(day(/^Sunday 14 February 2027/));
    await summary('February 2027: 4 open times on 3 selected dates');
    expect(day(/^Tuesday 16 February 2027, 1 open time/)).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(day(/^Sunday 14 February 2027/));
    await summary('February 2027: 3 open times on 2 selected dates');
    await userEvent.click(screen.getByRole('button', { name: 'Show whole month' }));
    await summary('February 2027: 6 open times');
    expect(requests).toHaveLength(2);
  });

  it('disables full dates and places the selection mark below the date', async () => {
    await search();
    await summary('February 2027: 6 open times');
    const full = day(/^Tuesday 2 February 2027, 0 open times/);
    expect(full).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(full);
    expect(full).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('February 2027: 6 open times')).toBeVisible();

    const available = day(/^Saturday 6 February 2027, 2 open times/);
    expect(available).toHaveAttribute('aria-disabled', 'false');
    await userEvent.click(available);
    expect(available).toHaveAttribute('aria-pressed', 'true');
    expect(available.querySelector('.month-day-number svg')).toBeNull();
    expect(available.querySelector('.month-day-count svg')).toBeInTheDocument();
  });

  it('clears a selected date when its last open time is taken', async () => {
    await search();
    await summary('February 2027: 6 open times');
    await userEvent.click(day(/^Tuesday 9 February/));
    await summary('February 2027: 1 open time on 1 selected date');

    open = open.filter((row) => row.startsAt !== at('2027-02-09', '10:00'));
    act(() => window.dispatchEvent(new Event('focus')));
    await summary('February 2027: 5 open times');
    expect(day(/^Tuesday 9 February 2027, 0 open times/)).toHaveAttribute('aria-disabled', 'true');
    expect(day(/^Tuesday 9 February/)).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows cached availability on return but waits for fresh times before booking', async () => {
    await search();
    await summary('February 2027: 6 open times');
    await userEvent.click(screen.getByRole('button', { name: 'My visits' }));

    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get('*/api/availability', async ({ request }) => {
        await pending;
        return HttpResponse.json({ entries: inRange(open.slice(1), new URL(request.url)) });
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Find a specialist' }));
    expect(screen.getByText('February 2027: 6 open times')).toBeVisible();
    expect(screen.getByRole('button', { name: /^09:00 – 09:30/ })).toBeDisabled();

    await act(async () => release());
    await summary('February 2027: 5 open times');
    expect(screen.queryByRole('button', { name: /^09:00 – 09:30/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^09:30 – 10:00/ })).toBeEnabled();
  });

  it('does not confirm a selected time that disappears during refresh', async () => {
    await search();
    await summary('February 2027: 6 open times');
    await userEvent.click(screen.getByRole('button', { name: /^09:00 – 09:30/ }));
    expect(screen.getByRole('button', { name: 'Confirm booking' })).toBeEnabled();

    open = open.slice(1);
    act(() => window.dispatchEvent(new Event('focus')));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be confirmed');
    expect(screen.getByRole('button', { name: 'Confirm booking' })).toBeDisabled();
  });

  it('keeps the specialty but not the dates when the month changes', async () => {
    await search();
    await summary('February 2027: 6 open times');
    await userEvent.selectOptions(screen.getByLabelText('Specialty'), 'Cardiology');
    await summary('February 2027: 1 open time');
    await userEvent.click(day(/^Saturday 20 February/));
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    await screen.findByRole('heading', { name: 'No open times left in March 2027' });
    expect(screen.getByLabelText('Specialty')).toHaveValue('Cardiology');
    await userEvent.click(screen.getByRole('button', { name: 'Search all specialties' }));
    expect(screen.getByLabelText('Specialty')).toHaveValue('');
    await userEvent.click(screen.getByRole('button', { name: 'Today' }));
    await summary('February 2027: 6 open times');
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled();
  });

  it('keeps the previous results labelled and disabled while the next month loads', async () => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get('*/api/availability', async ({ request }) => {
        const url = new URL(request.url);
        if ((url.searchParams.get('from') ?? '') >= '2027-02-28') await pending;
        return HttpResponse.json({ entries: inRange(open, url) });
      }),
    );
    await search();
    await summary('February 2027: 6 open times');
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));

    expect(screen.getByRole('heading', { name: 'Open times in February 2027' })).toBeVisible();
    expect(screen.getByText('Loading March 2027…')).toBeVisible();
    expect(screen.getByRole('button', { name: /^09:00 – 09:30/ })).toBeDisabled();
    expect(screen.queryByRole('heading', { name: 'No open times left in March 2027' })).toBeNull();

    await act(async () => release());
    expect(
      await screen.findByRole('heading', { name: 'No open times left in March 2027' }),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: /^09:00 – 09:30/ })).not.toBeInTheDocument();
  });

  it('marks a half month as unknown instead of empty, then recovers', async () => {
    let broken = true;
    server.use(
      http.get('*/api/availability', ({ request }) => {
        const url = new URL(request.url);
        if (broken && url.searchParams.get('from') === '2027-02-15T22:00:00.000Z')
          return new HttpResponse(null, { status: 503 });
        return HttpResponse.json({ entries: inRange(open.slice(4), url) });
      }),
    );
    await search();
    expect(await screen.findByRole('alert')).toHaveTextContent('February 2027 is incomplete');
    expect(day(/^Saturday 20 February 2027, availability unknown/)).toBeVisible();
    expect(day(/^Saturday 20 February 2027, availability unknown/)).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(day(/^Saturday 6 February 2027, 0 open times/)).toBeVisible();
    expect(screen.queryByText(/No open times/)).not.toBeInTheDocument();
    broken = false;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await summary('February 2027: 2 open times');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('ignores a slow month after moving on', async () => {
    server.use(
      http.get('*/api/availability', async ({ request }) => {
        const url = new URL(request.url);
        if ((url.searchParams.get('from') ?? '') < '2027-02-28') await delay(150);
        return HttpResponse.json({ entries: inRange(open, url) });
      }),
    );
    await search();
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    await summary('March 2027: 0 open times');
    await act(() => delay(250));
    expect(screen.getByText('March 2027: 0 open times')).toBeVisible();
  });

  it('separates two doctors with the same name at one clinic', async () => {
    open = [
      slot(at('2027-02-06', '09:00')),
      slot(at('2027-02-06', '09:00'), { doctorId: 'doctor-2' }),
    ];
    await search();
    await summary('February 2027: 2 open times');
    expect(screen.getAllByText('Dr Ana Ionescu')).toHaveLength(2);
  });

  it('supports the keyboard and jumps to the earliest time without booking', async () => {
    await search();
    await summary('February 2027: 6 open times');
    const user = userEvent.setup();
    day(/^Monday 1 February/).focus();
    await user.keyboard('{ArrowRight}{ArrowDown}');
    expect(day(/^Tuesday 9 February/)).toHaveFocus();
    await user.keyboard(' ');
    expect(day(/^Tuesday 9 February/)).toHaveAttribute('aria-pressed', 'true');
    await user.keyboard('{End}');
    expect(day(/^Sunday 14 February/)).toHaveFocus();
    await user.keyboard('{PageDown}');
    expect(day(/^Sunday 14 March/)).toHaveFocus();
    await user.keyboard('{PageUp}');
    await summary('February 2027: 6 open times');
    await user.click(screen.getByRole('button', { name: 'Earliest available' }));
    expect(screen.getByRole('button', { name: /^09:00 – 09:30, Saturday 6/ })).toHaveFocus();
    expect(screen.queryByRole('heading', { name: 'Confirm your visit' })).not.toBeInTheDocument();
  });

  it('keeps the filters after a conflict and shows fresh times', async () => {
    server.use(
      http.post('*/api/appointments', () => {
        open = open.slice(1);
        return HttpResponse.json({ code: 'slot-unavailable' }, { status: 409 });
      }),
    );
    await search();
    await summary('February 2027: 6 open times');
    await userEvent.click(day(/^Saturday 6 February/));
    await userEvent.click(screen.getByRole('button', { name: /^09:00 – 09:30/ }));
    expect(screen.getByRole('heading', { name: 'Confirm your visit' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm booking' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('no longer available');
    expect(alert).toHaveFocus();
    expect(screen.getByText('February 2027: 1 open time on 1 selected date')).toBeVisible();
    expect(screen.queryByRole('button', { name: /^09:00 – 09:30/ })).not.toBeInTheDocument();
  });

  it('reuses the request ID after a lost response and shows the confirmed visit', async () => {
    const sent: { slotId: string; requestId: string }[] = [];
    const visit = { ...open[2], appointmentId: 'visit' };
    server.use(
      http.post('*/api/appointments', async ({ request }) => {
        sent.push((await request.json()) as (typeof sent)[number]);
        return sent.length === 1 ? HttpResponse.error() : HttpResponse.json(visit);
      }),
      http.get('*/api/appointments', ({ request }) =>
        HttpResponse.json({ entries: inRange([visit], new URL(request.url)) }),
      ),
    );
    await search();
    await userEvent.click(await screen.findByRole('button', { name: /^10:00 – 10:30/ }));
    const review = screen.getByRole('region', { name: 'Confirm your visit' });
    for (const text of ['Dr Ana Ionescu', 'Neurology', /Copou/, 'Tuesday 9 February 2027'])
      expect(within(review).getByText(text)).toBeVisible();
    expect(review).toHaveTextContent('10:00 – 10:30, Bucharest time (GMT+2)');
    expect(review).toHaveTextContent('30 minutes');
    expect(review).toHaveTextContent('You can cancel at any time before the visit starts');
    await userEvent.click(screen.getByRole('button', { name: 'Confirm booking' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('cannot book twice');
    await userEvent.click(screen.getByRole('button', { name: 'Confirm booking' }));
    expect(await screen.findByText('Appointment confirmed.')).toHaveFocus();
    expect(await screen.findByRole('button', { name: /^Cancel appointment/ })).toBeVisible();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
  });

  it('shows times but blocks booking without consent', async () => {
    const profile = { ...patientProfile, consentGranted: false };
    backend.profile = profile;
    renderApp({
      entries: [{ pathname: PATHS.appointments, state: { find: true, specialty: 'Neurology' } }],
      authStatus: 'authenticated',
      profile,
    });
    await summary('February 2027: 5 open times');
    expect(screen.getByLabelText('Specialty')).toHaveValue('Neurology');
    expect(screen.getByRole('link', { name: 'Manage consent' })).toBeVisible();
    expect(screen.getByRole('button', { name: /^10:00 – 10:30/ })).toBeDisabled();
  });
});

describe('doctor publication', () => {
  const friday = '2027-02-05';
  const clinic = 'Demo Clinic Copou';
  let entries: Visit[];
  let withdrawn: string[];
  beforeEach(() => {
    entries = [];
    withdrawn = [];
    server.use(
      http.get('*/api/doctor/schedule', ({ request }) =>
        HttpResponse.json({ clinic, entries: inRange(entries, new URL(request.url)), withdrawn }),
      ),
    );
  });
  async function addOnFriday() {
    const profile = { ...patientProfile, role: 'DOCTOR' as const, fullName: 'Dr Ana Ionescu' };
    backend.profile = profile;
    renderApp({ entries: [PATHS.doctorSchedule], authStatus: 'authenticated', profile });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Add slots on Friday 5 February 2027' }),
    );
    await screen.findByRole('checkbox', { name: /^09:00/ });
  }
  const batch = (reply: (body: { startsAt: string[]; reopen: string[] }) => Response) => {
    const sent: { startsAt: string[]; reopen: string[] }[] = [];
    server.use(
      http.post('*/api/doctor/slots/batch', async ({ request }) => {
        const body = (await request.json()) as (typeof sent)[number];
        sent.push(body);
        return reply(body);
      }),
    );
    return sent;
  };

  it('publishes ten slots around lunch, a skipped time and a booking', async () => {
    entries = [slot(at(friday, '14:00'), { appointmentId: 'visit', patientName: 'Mara Pop' })];
    const sent = batch(({ startsAt }) => {
      const [taken, ...created] = startsAt.map((start) => slot(start));
      // Another tab published the first time after this preview was loaded.
      entries.push(taken, ...created);
      return HttpResponse.json({
        created,
        skipped: [{ startsAt: taken.startsAt, reason: 'OPEN' }],
      });
    });
    await addOnFriday();
    expect(screen.getByLabelText('Publication date')).toHaveValue(friday);
    await userEvent.click(screen.getByRole('button', { name: 'Add another range' }));
    expect(screen.getByLabelText('Range 2 from')).toHaveValue('13:00');
    expect(screen.getByLabelText('Range 2 to')).toHaveValue('16:00');
    expect(screen.getByRole('button', { name: 'Publish 11 slots' })).toBeEnabled();
    expect(screen.queryByRole('checkbox', { name: /^14:00/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: /^10:30/ }));
    expect(screen.getByText('12 slots: 10 to publish, 1 turned off, 1 booked.')).toBeVisible();
    await userEvent.dblClick(screen.getByRole('button', { name: 'Publish 10 slots' }));
    expect(await screen.findByText('9 slots published. 1 time was already taken.')).toHaveFocus();
    expect(sent).toHaveLength(1);
    expect(sent[0].startsAt).toHaveLength(10);
    expect(sent[0].startsAt).not.toContain(at(friday, '10:30'));
    expect(sent[0].startsAt).not.toContain(at(friday, '14:00'));
    expect(sent[0].reopen).toEqual([]);
    // The ranges stay for corrections and the preview shows what is live.
    expect(screen.getByLabelText('Range 2 from')).toHaveValue('13:00');
    expect(screen.getByRole('button', { name: 'Nothing to publish' })).toBeDisabled();
  });

  it('explains overlapping ranges and blocks publishing', async () => {
    await addOnFriday();
    await userEvent.click(screen.getByRole('button', { name: 'Add another range' }));
    await userEvent.selectOptions(screen.getByLabelText('Range 2 from'), '11:30');
    expect(screen.getAllByText('This range overlaps another one.')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Nothing to publish' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Remove range 2' }));
    expect(screen.getByRole('button', { name: 'Publish 6 slots' })).toBeEnabled();
  });

  it('checks the server after a lost response instead of sending again', async () => {
    const sent = batch(({ startsAt }) => {
      entries.push(...startsAt.map((start) => slot(start)));
      return HttpResponse.error();
    });
    await addOnFriday();
    await userEvent.click(screen.getByRole('button', { name: 'Publish 6 slots' }));
    expect(await screen.findByText(/^6 slots published/)).toBeVisible();
    expect(sent).toHaveLength(1);
  });

  it('refreshes a stale preview when the server rejects it', async () => {
    batch(() => {
      entries.push(slot(at(friday, '09:00')));
      return HttpResponse.json({ code: 'invalid-slots' }, { status: 400 });
    });
    await addOnFriday();
    await userEvent.click(screen.getByRole('button', { name: 'Publish 6 slots' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Some of these times have passed');
    expect(screen.getByRole('button', { name: 'Publish 5 slots' })).toBeEnabled();
  });

  it('leaves closed times off until the doctor reopens them', async () => {
    withdrawn = [at(friday, '09:30')];
    const sent = batch(({ startsAt }) =>
      HttpResponse.json({ created: startsAt.map((start) => slot(start)), skipped: [] }),
    );
    await addOnFriday();
    const closed = screen.getByRole('checkbox', { name: /^09:30.*Closed by you/ });
    expect(closed).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Publish 5 slots' })).toBeEnabled();
    await userEvent.click(closed);
    await userEvent.click(screen.getByRole('button', { name: 'Publish 6 slots' }));
    await waitFor(() => expect(sent[0]?.reopen).toEqual([at(friday, '09:30')]));
  });

  it('publishes one slot, keeps the edit date when the week changes, and withdraws', async () => {
    server.use(
      http.post('*/api/doctor/slots', async ({ request }) => {
        const { startsAt } = (await request.json()) as { startsAt: string };
        const row = slot(startsAt, { slotId: 'one' });
        entries.push(row);
        return HttpResponse.json(row, { status: 201 });
      }),
      http.delete('*/api/doctor/slots/one', () => {
        entries = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await addOnFriday();
    await userEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(screen.getByLabelText('Publication date')).toHaveValue(friday);
    await userEvent.click(screen.getByRole('button', { name: 'This week' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Single slot' }));
    await userEvent.selectOptions(screen.getByLabelText('Time'), '17:00 – 17:30');
    await userEvent.click(screen.getByRole('button', { name: 'Publish slot' }));
    expect(await screen.findByText('17:00 – 17:30 published.')).toBeVisible();
    await userEvent.click(await screen.findByRole('button', { name: /^Withdraw slot/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));
    expect(await screen.findByText('Slot withdrawn.')).toBeVisible();
  });
});
