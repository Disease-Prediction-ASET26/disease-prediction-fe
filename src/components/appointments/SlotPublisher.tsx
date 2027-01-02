import { useEffect, useRef, useState } from 'react';
import type { AppointmentClient, Calendar } from '../../api/appointments';
import { NetworkError } from '../../api/errors';
import type { Notice } from '../../application/useCalendarAction';
import { useCalendarAction } from '../../application/useCalendarAction';
import { clinicDate, dateLabel, slotLabel } from '../../domain/clinicTime';
import type { SlotState, TimeRange } from '../../domain/slotRanges';
import {
  dayTimes,
  END_OF_DAY,
  isOn,
  nextRange,
  previewSlots,
  slotState,
} from '../../domain/slotRanges';
import { Icon } from '../ui/Icon';
import { Skeleton } from '../ui/Skeleton';
import { CalendarNotice, LoadProblem } from './CalendarNotice';

const STATE_TEXT: Record<SlotState, string> = {
  new: 'New',
  closed: 'Closed by you',
  open: 'Already open',
  booked: 'Booked',
  past: 'Past',
};
const slots = (n: number) => `${n} slot${n === 1 ? '' : 's'}`;
const times = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? `time ${one}` : `times ${many}`}`;

export interface SlotPublisherProps {
  client: AppointmentClient;
  /** Changes when the doctor asks to add slots, to bring the date field into focus. */
  focusKey: number;
  day: string;
  onDay: (day: string) => void;
  /** The publication day's own calendar, whichever week is on screen. */
  data?: Calendar;
  problem?: string;
  refreshing: boolean;
  refresh: () => Promise<Calendar | null>;
  onPublished: () => void;
}

export function SlotPublisher(props: SlotPublisherProps) {
  const { client, focusKey, day, onDay, data, problem, refreshing, refresh, onPublished } = props;
  const today = clinicDate(new Date());
  const [single, setSingle] = useState(false);
  const [time, setTime] = useState('');
  const [ranges, setRanges] = useState<TimeRange[]>([{ id: 0, from: '09:00', to: '12:00' }]);
  const [switched, setSwitched] = useState<ReadonlySet<string>>(new Set());
  const { pending, notice, setNotice, run } = useCalendarAction();
  const dateField = useRef<HTMLInputElement>(null);
  useEffect(() => dateField.current?.focus(), [focusKey]);

  const now = Date.now();
  const all = dayTimes(day);
  const entries = data?.entries ?? [];
  const withdrawn = data?.withdrawn ?? [];
  const preview = previewSlots(day, ranges, entries, withdrawn, now);
  const chosen = preview.slots.filter((slot) => isOn(slot, switched));
  const available = all
    .map(({ start }) => ({ start, state: slotState(start, entries, withdrawn, now) }))
    .filter(({ state }) => state === 'new' || state === 'closed');
  const picked = available.find(({ start }) => start === time);
  const count = (state: SlotState) => preview.slots.filter((slot) => slot.state === state).length;
  const summary = [
    `${chosen.length} to publish`,
    ...(
      [
        ['turned off', count('new') + count('closed') - chosen.length],
        ['booked', count('booked')],
        ['already open', count('open')],
        ['past', count('past')],
      ] as const
    )
      .filter(([, n]) => n)
      .map(([label, n]) => `${n} ${label}`),
  ].join(', ');

  function edit(id: number, change: Partial<TimeRange>) {
    setNotice(null);
    setRanges(ranges.map((range) => (range.id === id ? { ...range, ...change } : range)));
  }

  function publish(send: () => Promise<Notice>, starts: string[]) {
    void run(async () => {
      try {
        const result = await send();
        await refresh();
        return result;
      } catch (cause) {
        const fresh = await refresh();
        if (!(cause instanceof NetworkError)) throw cause;
        // The request may have gone through. Report what the server has, never resend blindly.
        if (!fresh)
          return {
            kind: 'error',
            text: 'The connection dropped, so we do not know whether the slots were published. Refresh the preview before you publish again.',
          };
        const live = starts.filter((start) =>
          ['open', 'booked'].includes(slotState(start, fresh.entries, [], 0)),
        ).length;
        if (live === starts.length)
          return { kind: 'success', text: `${slots(live)} published after a slow connection.` };
        return {
          kind: 'error',
          text: `The connection dropped. ${live} of ${slots(starts.length)} published. The preview is up to date, so you can publish the rest.`,
        };
      } finally {
        onPublished();
      }
    });
  }
  const publishDay = () =>
    publish(
      async () => {
        const { created, skipped } = await client.publishBatch(
          chosen.map(({ start }) => start),
          chosen.filter(({ state }) => state === 'closed').map(({ start }) => start),
        );
        const closed = skipped.filter(({ reason }) => reason === 'WITHDRAWN').length;
        const taken = skipped.length - closed;
        return {
          kind: 'success',
          text: [
            `${slots(created.length)} published.`,
            ...(taken ? [`${times(taken, 'was', 'were')} already taken.`] : []),
            ...(closed ? [`${times(closed, 'you closed stays', 'you closed stay')} closed.`] : []),
          ].join(' '),
        };
      },
      chosen.map(({ start }) => start),
    );
  const publishOne = (start: string) =>
    publish(async () => {
      await client.publish(start);
      return { kind: 'success', text: `${slotLabel(start)} published.` };
    }, [start]);

  const extra = nextRange(day, ranges);
  return (
    <section className="panel slot-publisher" aria-labelledby="publish-heading">
      <h2 id="publish-heading">Add slots</h2>
      <CalendarNotice notice={notice} />
      {problem && <LoadProblem text={problem} onRetry={() => void refresh()} />}
      <div className="control-grid">
        <label className="field">
          Publication date
          <input
            ref={dateField}
            type="date"
            value={day}
            min={today}
            max="9998-12-31"
            disabled={pending}
            onChange={(event) => {
              if (!event.target.value || !event.target.validity.valid) return;
              setNotice(null);
              setTime('');
              onDay(event.target.value);
            }}
          />
        </label>
        <div className="input-mode">
          <div className="segmented" role="radiogroup" aria-label="How to add slots">
            {[false, true].map((value) => (
              <label
                key={String(value)}
                className={'segment' + (single === value ? ' is-active' : '')}
              >
                <input
                  type="radio"
                  name="publish-mode"
                  checked={single === value}
                  disabled={pending}
                  onChange={() => {
                    setNotice(null);
                    setSingle(value);
                  }}
                />
                {value ? 'Single slot' : 'Time ranges'}
              </label>
            ))}
          </div>
        </div>
      </div>

      {single ? (
        <div className="single-slot">
          <label className="field">
            Time
            <select
              value={picked ? time : ''}
              disabled={pending || !available.length}
              onChange={(event) => setTime(event.target.value)}
            >
              <option value="">
                {!data
                  ? 'Loading times…'
                  : available.length
                    ? 'Choose a time'
                    : 'No remaining times'}
              </option>
              {data &&
                available.map(({ start, state }) => (
                  <option key={start} value={start}>
                    {slotLabel(start)}
                    {state === 'closed' ? ' (closed by you)' : ''}
                  </option>
                ))}
            </select>
          </label>
        </div>
      ) : (
        <div className="publisher-layout">
          <div role="group" aria-labelledby="ranges-heading">
            <h3 id="ranges-heading">Working hours</h3>
            {ranges.map((range, i) => {
              const error = preview.errors[range.id];
              const field = (side: 'from' | 'to') => {
                const labels = all.map(({ label }) => label);
                const options = side === 'from' ? labels : [...labels.slice(1), END_OF_DAY];
                if (!options.includes(range[side])) options.unshift(range[side]);
                return (
                  <label className="field">
                    {side === 'from' ? 'From' : 'To'}
                    <select
                      value={range[side]}
                      disabled={pending}
                      aria-label={`Range ${i + 1} ${side}`}
                      aria-invalid={!!error}
                      aria-describedby={error ? `range-error-${range.id}` : undefined}
                      onChange={(event) => edit(range.id, { [side]: event.target.value })}
                    >
                      {options.map((label) => (
                        <option key={label}>{label}</option>
                      ))}
                    </select>
                  </label>
                );
              };
              return (
                <div key={range.id} className="time-range">
                  {field('from')}
                  {field('to')}
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Remove range ${i + 1}`}
                    disabled={pending || ranges.length === 1}
                    onClick={() => setRanges(ranges.filter(({ id }) => id !== range.id))}
                  >
                    <Icon name="close" size={16} />
                  </button>
                  {error && (
                    <p id={`range-error-${range.id}`} role="alert" className="range-error">
                      {error}
                    </p>
                  )}
                </div>
              );
            })}
            <button
              type="button"
              className="button secondary"
              disabled={pending || !extra}
              onClick={() =>
                extra &&
                setRanges([
                  ...ranges,
                  { id: Math.max(...ranges.map(({ id }) => id)) + 1, ...extra },
                ])
              }
            >
              <Icon name="plus" size={16} /> Add another range
            </button>
          </div>
          <div role="group" aria-labelledby="preview-heading" aria-busy={!data}>
            <h3 id="preview-heading">Preview</h3>
            {!data ? (
              !problem && <Skeleton label="Loading this day…" />
            ) : Object.keys(preview.errors).length ? (
              <p className="control-note">Correct the working hours to see the slots.</p>
            ) : (
              <>
                <p role="status" className="control-note">
                  {slots(preview.slots.length)}: {summary}.
                </p>
                <ul className="slot-grid">
                  {preview.slots.map((slot) => {
                    const on = isOn(slot, switched);
                    const editable = slot.state === 'new' || slot.state === 'closed';
                    return (
                      <li key={slot.start}>
                        {editable ? (
                          <label className={'slot' + (on ? ' is-on' : '')}>
                            <input
                              type="checkbox"
                              checked={on}
                              disabled={pending}
                              onChange={() => {
                                const next = new Set(switched);
                                if (!next.delete(slot.start)) next.add(slot.start);
                                setSwitched(next);
                              }}
                            />
                            <span>{slotLabel(slot.start)}</span>
                            <small>
                              {on || slot.state === 'closed' ? STATE_TEXT[slot.state] : 'Off'}
                            </small>
                          </label>
                        ) : (
                          <div className="slot is-fixed">
                            <Icon
                              name={
                                slot.state === 'open'
                                  ? 'check'
                                  : slot.state === 'booked'
                                    ? 'lock'
                                    : 'clock'
                              }
                              size={16}
                            />
                            <span>{slotLabel(slot.start)}</span>
                            <small>{STATE_TEXT[slot.state]}</small>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        </div>
      )}

      <div className="publish-bar">
        <p>
          <strong>{dateLabel(day)}</strong>
          <span>{data?.clinic}</span>
        </p>
        {single ? (
          <button
            type="button"
            className="button primary"
            disabled={pending || refreshing || !!problem || !data || !picked}
            onClick={() => picked && publishOne(picked.start)}
          >
            {pending ? 'Publishing…' : 'Publish slot'}
          </button>
        ) : (
          <button
            type="button"
            className="button primary"
            disabled={pending || refreshing || !!problem || !data || !chosen.length}
            onClick={publishDay}
          >
            {pending
              ? 'Publishing…'
              : chosen.length
                ? `Publish ${slots(chosen.length)}`
                : 'Nothing to publish'}
          </button>
        )}
      </div>
    </section>
  );
}
