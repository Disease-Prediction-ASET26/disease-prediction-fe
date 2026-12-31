import { useEffect, useRef, useState } from 'react';
import type { Visit } from '../../api/appointments';
import { clinicDate, dateLabel, SLOT_MS, slotLabel } from '../../domain/clinicTime';
import { Badge } from '../ui/Layout';

export interface VisitRowProps {
  row: Visit;
  doctor: boolean;
  pending: boolean;
  /** Cancels a booked visit, or withdraws the doctor's open slot. */
  onRemove: (row: Visit) => void;
}

function status(row: Visit) {
  const start = Date.parse(row.startsAt);
  if (row.cancelledAt) return <Badge>Cancelled</Badge>;
  if (!row.appointmentId) return <Badge tone="yellow">Open</Badge>;
  if (start > Date.now()) return <Badge tone="green">Confirmed</Badge>;
  return <Badge>{start + SLOT_MS > Date.now() ? 'In progress' : 'Past visit'}</Badge>;
}

export function VisitRow({ row, doctor, pending, onRemove }: VisitRowProps) {
  const [confirming, setConfirming] = useState(false);
  const question = useRef<HTMLParagraphElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirming) question.current?.focus();
  }, [confirming]);

  const day = clinicDate(new Date(row.startsAt));
  const booked = !!row.appointmentId;
  const removable = !row.cancelledAt && Date.parse(row.startsAt) > Date.now();
  const who = doctor ? (row.patientName ?? 'Open slot') : row.doctorName;
  const when = `${dateLabel(day)}, ${slotLabel(row.startsAt)}`;
  return (
    <li className="visit-row">
      <div className="visit-details">
        <strong>{who}</strong>
        {!doctor && <span> · {row.specialty}</span>}
        <p>
          <time dateTime={row.startsAt}>{doctor ? slotLabel(row.startsAt) : when}</time>
        </p>
        <small>{row.address}</small>
        {row.cancelledAt && (
          <p>
            Cancelled by {row.cancelledBy?.toLowerCase()} on{' '}
            {dateLabel(clinicDate(new Date(row.cancelledAt)))}
          </p>
        )}
      </div>
      <div className="visit-status">{status(row)}</div>
      <div className="visit-action">
        {removable && !confirming && (
          <button
            type="button"
            ref={opener}
            className="button secondary"
            disabled={pending}
            aria-label={`${booked ? 'Cancel appointment' : 'Withdraw slot'}, ${when}`}
            onClick={() => setConfirming(true)}
          >
            {booked ? 'Cancel appointment' : 'Withdraw slot'}
          </button>
        )}
      </div>
      {removable && confirming && (
        <div className="visit-confirm">
          <p ref={question} tabIndex={-1}>
            {booked
              ? `Cancel the visit with ${who} on ${when}?` +
                (doctor ? ' The time stays closed.' : ' The time opens for other patients.')
              : `Withdraw the open slot on ${when}? Patients will no longer see it.`}
          </p>
          <div className="calendar-actions">
            <button
              type="button"
              className="button primary"
              disabled={pending}
              onClick={() => onRemove(row)}
            >
              {booked ? 'Confirm cancellation' : 'Confirm withdrawal'}
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={pending}
              onClick={() => {
                setConfirming(false);
                requestAnimationFrame(() => opener.current?.focus());
              }}
            >
              Go back
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
