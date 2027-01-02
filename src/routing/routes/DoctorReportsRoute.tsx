import { useCallback, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useDoctorApiClient } from '../../api/DoctorApiContext';
import type { DoctorReportDetail } from '../../api/HttpDoctorApiClient';
import { useProfile } from '../../application/ProfileContext';
import { useLoad } from '../../application/useLoad';
import { useInvalidateResources } from '../../application/resourceCache';
import { PredictionResultView } from '../../components/PredictionResultView';
import { Icon } from '../../components/ui/Icon';
import { Badge, EmptyState, PageHeader } from '../../components/ui/Layout';
import { Skeleton } from '../../components/ui/Skeleton';
import { UrgencyBanner } from '../../components/UrgencyBanner';
import { formatDate, reportStatusLabel, urgencyLabel } from '../../domain/history';
import { toDisplayName } from '../../domain/symptoms';
import { doctorReportPath, PATHS } from '../paths';

export function DoctorAssessmentsRoute() {
  const { profile } = useProfile();
  return profile?.doctorVerified === false ? <PendingVerification /> : <DoctorInbox />;
}

export function DoctorAssessmentDetailRoute() {
  const { reportId = '' } = useParams();
  const { profile } = useProfile();
  return profile?.doctorVerified === false ? (
    <PendingVerification />
  ) : (
    <DoctorReport key={reportId} reportId={reportId} />
  );
}

function PendingVerification() {
  return (
    <main>
      <PageHeader title="Assessment inbox" />
      <section className="panel">
        <EmptyState
          title="Waiting for verification"
          body="An administrator must verify your licence before you can review patient assessments."
        />
      </section>
    </main>
  );
}

function DoctorInbox() {
  const client = useDoctorApiClient();
  const load = useCallback(() => client.listReports(), [client]);
  const { state, reload } = useLoad(load, 'doctor-inbox', 'doctor:inbox');

  return (
    <main>
      <PageHeader title="Assessment inbox" description="Patient reports assigned to you." />
      {state.status === 'loading' && <Skeleton label="Loading your inbox…" />}
      {state.status === 'error' && <LoadError message={state.message} retry={reload} />}
      {state.status === 'success' && (
        <section className="panel" aria-label="Assigned reports">
          {state.data.length === 0 ? (
            <EmptyState title="Your inbox is empty" body="Reports sent to you will appear here." />
          ) : (
            <ul className="rows" aria-label="Reports">
              {state.data.map((report) => (
                <li key={report.id}>
                  <Link className="data-row" to={doctorReportPath(report.id)}>
                    <span className="row-main">
                      <strong>{report.topDisease ?? 'Symptom report'}</strong>
                      {' · '}
                      <time dateTime={report.sentAt ?? report.createdAt}>
                        {formatDate(report.sentAt ?? report.createdAt)}
                      </time>
                    </span>
                    <span>
                      {report.highestUrgency && (
                        <Badge>{urgencyLabel(report.highestUrgency)}</Badge>
                      )}
                      <Badge tone={report.status === 'REVIEWED' ? 'green' : 'blue'}>
                        {reportStatusLabel(report.status)}
                      </Badge>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}

function DoctorReport({ reportId }: { reportId: string }) {
  const client = useDoctorApiClient();
  const load = useCallback(() => client.openReport(reportId), [client, reportId]);
  const { state, reload } = useLoad(load, reportId);
  return (
    <main className="narrow-page">
      <Link className="text-button back-link" to={PATHS.doctorAssessments}>
        <Icon name="back" size={16} /> Back to assessment inbox
      </Link>
      {state.status === 'loading' && <Skeleton label="Loading the report…" variant="detail" />}
      {state.status === 'error' && <LoadError message={state.message} retry={reload} />}
      {state.status === 'success' && <ReviewForm initialReport={state.data} />}
    </main>
  );
}

function ReviewForm({ initialReport }: { initialReport: DoctorReportDetail }) {
  const client = useDoctorApiClient();
  const invalidate = useInvalidateResources();
  const [report, setReport] = useState(initialReport);
  const [notes, setNotes] = useState(initialReport.clinicalNotes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!notes.trim() || saving) return;
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const reviewed = await client.reviewReport(report.id, notes.trim());
      invalidate();
      setReport(reviewed);
      setNotes(reviewed.clinicalNotes ?? '');
      setSaved(true);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The review could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Patient assessment"
        description={<time dateTime={report.createdAt}>{formatDate(report.createdAt)}</time>}
        action={<Badge>{reportStatusLabel(report.status)}</Badge>}
      />
      <UrgencyBanner
        urgency={report.result?.highestUrgency ?? null}
        redFlags={report.result?.redFlags}
      />
      <section className="panel report-section" aria-labelledby="doctor-symptoms">
        <h2 id="doctor-symptoms">Symptoms</h2>
        <p>
          Confirmed: {report.confirmedSymptoms?.map(toDisplayName).join(', ') || 'None recorded'}
        </p>
        <p>Denied: {report.deniedSymptoms?.map(toDisplayName).join(', ') || 'None recorded'}</p>
      </section>
      {report.result && report.result.highestUrgency !== 'EMERGENCY' && (
        <PredictionResultView result={report.result} />
      )}
      <section className="panel report-section" aria-labelledby="doctor-review">
        <h2 id="doctor-review">Review</h2>
        <form className="field" onSubmit={(event) => void submit(event)}>
          <label htmlFor="doctor-review-notes">Clinical notes for the patient</label>
          <textarea
            id="doctor-review-notes"
            rows={5}
            required
            disabled={saving}
            value={notes}
            onChange={(event) => {
              setNotes(event.target.value);
              setSaved(false);
            }}
          />
          {error && (
            <p className="message message-error" role="alert">
              {error}
            </p>
          )}
          {saved && <p role="status">Review saved. The patient can now read your notes.</p>}
          <div>
            <button type="submit" className="button primary" disabled={saving || !notes.trim()}>
              {saving ? 'Saving…' : 'Save review'}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}

function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="message message-error" role="alert">
      <p>{message}</p>
      <button type="button" className="button secondary" onClick={retry}>
        Try again
      </button>
    </div>
  );
}
