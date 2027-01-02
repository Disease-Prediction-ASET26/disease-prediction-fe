import { useId, useState } from 'react';
import { useAuditEvents } from '../../../application/useAdmin';
import { Icon } from '../../../components/ui/Icon';
import type { BadgeTone } from '../../../components/ui/Layout';
import { Badge, EmptyState, PageHeader } from '../../../components/ui/Layout';
import type { AuditAction, AuditOutcome, AuditResourceType } from '../../../domain/admin';
import {
  AUDIT_ACTIONS,
  AUDIT_OUTCOMES,
  AUDIT_RESOURCE_TYPES,
  auditActionLabel,
  auditOutcomeLabel,
  resourceTypeLabel,
} from '../../../domain/admin';
import { ROLE_LABELS } from '../../navigation';
import { LoadMessages, Pager } from './common';
import { formatDateTime } from './format';

const PAGE_SIZE = 25;

const OUTCOME_TONES: Record<AuditOutcome, BadgeTone> = {
  ALLOWED: 'green',
  DENIED: 'red',
  FAILED: 'orange',
};

/**
 * `/admin/audit` — the access audit (Lab 9 Part B), newest first (MDD Iteration 12c). Rows hold
 * ids, codes and roles only: no names, emails or symptoms. Reading it is audited too.
 */
export function AdminAuditRoute() {
  const id = useId();
  const [action, setAction] = useState<AuditAction | 'ALL'>('ALL');
  const [resourceType, setResourceType] = useState<AuditResourceType | 'ALL'>('ALL');
  const [outcome, setOutcome] = useState<AuditOutcome | 'ALL'>('ALL');
  const [page, setPage] = useState(0);
  const { state, reload } = useAuditEvents({
    action: action === 'ALL' ? undefined : action,
    resourceType: resourceType === 'ALL' ? undefined : resourceType,
    outcome: outcome === 'ALL' ? undefined : outcome,
    page,
    size: PAGE_SIZE,
  });

  /** A filter change starts again at the first page. */
  function filter<T extends string>(set: (value: T) => void) {
    return (event: { target: { value: string } }) => {
      setPage(0);
      set(event.target.value as T);
    };
  }

  return (
    <main>
      <PageHeader
        title="Access audit"
        description="Every access to personal data, with pseudonymous ids only. Reading this page is recorded too."
      />
      <div className="toolbar">
        <label htmlFor={`${id}-outcome`} className="visually-hidden">
          Filter by outcome
        </label>
        <select
          id={`${id}-outcome`}
          value={outcome}
          onChange={filter<AuditOutcome | 'ALL'>(setOutcome)}
        >
          <option value="ALL">All outcomes</option>
          {AUDIT_OUTCOMES.map((value) => (
            <option key={value} value={value}>
              {auditOutcomeLabel(value)}
            </option>
          ))}
        </select>
        <label htmlFor={`${id}-resource`} className="visually-hidden">
          Filter by data
        </label>
        <select
          id={`${id}-resource`}
          value={resourceType}
          onChange={filter<AuditResourceType | 'ALL'>(setResourceType)}
        >
          <option value="ALL">All data</option>
          {AUDIT_RESOURCE_TYPES.map((value) => (
            <option key={value} value={value}>
              {resourceTypeLabel(value)}
            </option>
          ))}
        </select>
        <label htmlFor={`${id}-action`} className="visually-hidden">
          Filter by action
        </label>
        <select
          id={`${id}-action`}
          value={action}
          onChange={filter<AuditAction | 'ALL'>(setAction)}
        >
          <option value="ALL">All actions</option>
          {AUDIT_ACTIONS.map((value) => (
            <option key={value} value={value}>
              {auditActionLabel(value)}
            </option>
          ))}
        </select>
      </div>
      <section className="panel" aria-label="Audit events">
        <LoadMessages state={state} reload={reload} loadingText="Loading the access audit…" />
        {state.status === 'success' &&
          (state.data.items.length === 0 ? (
            <EmptyState icon="audit" title="No events" body="No access matches these filters." />
          ) : (
            <>
              <ul className="rows audit-list" aria-label="Audit events">
                {state.data.items.map((event) => (
                  <li key={event.id}>
                    <div className="data-row admin-row">
                      <span className="row-icon">
                        <Icon name={event.outcome === 'ALLOWED' ? 'check' : 'alert'} />
                      </span>
                      <span className="row-main">
                        <strong>
                          {auditActionLabel(event.action)} · {resourceTypeLabel(event.resourceType)}
                        </strong>
                        <small>
                          {formatDateTime(event.occurredAt)} ·{' '}
                          {event.actorRole ? ROLE_LABELS[event.actorRole] : 'No profile'}
                          {event.actorUserId && ` ${event.actorUserId}`}
                        </small>
                        {(event.resourceId || event.reasonCode) && (
                          <small>
                            {event.resourceId && `Record ${event.resourceId}`}
                            {event.resourceId && event.reasonCode && ' · '}
                            {event.reasonCode && `Reason: ${event.reasonCode}`}
                          </small>
                        )}
                      </span>
                      <Badge tone={OUTCOME_TONES[event.outcome]}>
                        {auditOutcomeLabel(event.outcome)}
                      </Badge>
                    </div>
                  </li>
                ))}
              </ul>
              <Pager
                page={state.data.page}
                size={state.data.size}
                total={state.data.total}
                label="Audit pages"
                onPage={setPage}
              />
            </>
          ))}
      </section>
    </main>
  );
}
