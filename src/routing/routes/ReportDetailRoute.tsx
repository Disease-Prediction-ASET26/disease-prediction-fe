import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAssessmentApiClient } from '../../api/AssessmentApiContext';
import { useProfile } from '../../application/ProfileContext';
import { useInvalidateResources } from '../../application/resourceCache';
import { useAssessmentDetail } from '../../application/useStoredAssessments';
import { PredictionResultView } from '../../components/PredictionResultView';
import { UrgencyBanner } from '../../components/UrgencyBanner';
import { Icon } from '../../components/ui/Icon';
import { Badge, EmptyState, PageHeader } from '../../components/ui/Layout';
import { Skeleton } from '../../components/ui/Skeleton';
import type { AssessmentDetail } from '../../domain/history';
import { formatDate, reportStatusLabel } from '../../domain/history';
import { toDisplayName } from '../../domain/symptoms';
import { PATHS } from '../paths';

/**
 * `/reports/:assessmentId` — one stored assessment (`GET /api/assessments/{id}`): what the patient
 * shared, the urgency, the latest result and the report status. Only the owner can open it; the
 * backend answers 404 for anyone else.
 */
export function ReportDetailRoute() {
  const { assessmentId = '' } = useParams();
  const { state, reload } = useAssessmentDetail(assessmentId);

  return (
    <main className="narrow-page">
      <Link className="text-button back-link" to={PATHS.reports}>
        <Icon name="back" size={16} /> Back to my reports
      </Link>

      {state.status === 'loading' && (
        <>
          <h1>Assessment</h1>
          <Skeleton label="Loading the assessment…" variant="detail" />
        </>
      )}

      {state.status === 'error' &&
        (state.notFound ? (
          <>
            <h1>Assessment not found</h1>
            <section className="panel">
              <EmptyState
                title="We could not find this assessment"
                body="It may have been removed, or it belongs to another account."
              />
            </section>
          </>
        ) : (
          <>
            <h1>Assessment</h1>
            <div className="message message-error" role="alert">
              <p>{state.message}</p>
              <button type="button" className="button secondary" onClick={reload}>
                Try again
              </button>
            </div>
          </>
        ))}

      {state.status === 'success' && <Detail assessment={state.data} />}
    </main>
  );
}

function Detail({ assessment }: { assessment: AssessmentDetail }) {
  const client = useAssessmentApiClient();
  const { profile } = useProfile();
  const invalidate = useInvalidateResources();
  const [report, setReport] = useState(assessment.report);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const symptoms = assessment.confirmedSymptoms ?? [];
  const result = assessment.result ?? null;
  const urgency = result?.highestUrgency ?? null;
  const specialty = [...(result?.predictions ?? [])].sort((a, b) => a.rank - b.rank)[0]?.specialty;
  const canSend =
    assessment.status === 'COMPLETED' &&
    report.status === 'DRAFT' &&
    result &&
    urgency !== 'EMERGENCY';

  async function sendReport() {
    if (sending) return;
    setSending(true);
    setSendError(null);
    try {
      const sent = await client.sendReport(assessment.id);
      invalidate();
      setReport(sent);
    } catch (problem) {
      setSendError(problem instanceof Error ? problem.message : 'The report could not be sent.');
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Your assessment"
        description={
          <>
            <time dateTime={assessment.createdAt}>{formatDate(assessment.createdAt)}</time>
            {' · '}
            {assessment.status === 'IN_PROGRESS'
              ? 'This assessment still has an unanswered follow-up question.'
              : 'The result of this assessment, as it was when you completed it.'}
          </>
        }
        action={
          <Badge tone={report.status === 'REVIEWED' ? 'green' : 'blue'}>
            Report: {reportStatusLabel(report.status)}
          </Badge>
        }
      />

      <UrgencyBanner urgency={urgency} redFlags={result?.redFlags} />
      {assessment.status === 'COMPLETED' && result && urgency !== 'EMERGENCY' && (
        <p className="report-appointment">
          <Link className="text-button" to={PATHS.appointments} state={{ find: true, specialty }}>
            <Icon name="calendar" size={16} /> Find a specialist <Icon name="chevron" size={16} />
          </Link>
        </p>
      )}

      <section className="panel report-section" aria-labelledby="shared-heading">
        <h2 id="shared-heading">Symptoms shared</h2>
        {symptoms.length > 0 ? (
          <ul className="chips" aria-label="Confirmed symptoms">
            {symptoms.map((symptom) => (
              <li key={symptom}>{toDisplayName(symptom)}</li>
            ))}
          </ul>
        ) : (
          <p>No symptoms were recognised.</p>
        )}
        {assessment.freeText && (
          <div className="patient-words">
            <small>In your own words</small>
            <p>“{assessment.freeText}”</p>
          </div>
        )}
      </section>

      {canSend && (
        <section className="panel report-section" aria-labelledby="share-heading">
          <h2 id="share-heading">Share with a specialist</h2>
          <p>Send your symptoms and assessment result to a verified specialist for review.</p>
          {profile?.consentGranted ? (
            <button
              type="button"
              className="button primary"
              disabled={sending}
              onClick={() => void sendReport()}
            >
              {sending ? 'Sending…' : 'Send to specialist'}
            </button>
          ) : (
            <Link to={PATHS.account}>Manage your consent in Account</Link>
          )}
          {sendError && (
            <p className="message message-error" role="alert">
              {sendError}
            </p>
          )}
        </section>
      )}

      {report.doctorSpecialty || report.clinicalNotes ? (
        <section className="panel report-section" aria-labelledby="review-heading">
          <h2 id="review-heading">Specialist review</h2>
          {report.doctorSpecialty && <p>{report.doctorSpecialty}</p>}
          {report.reviewedAt && (
            <p className="report-meta">
              Reviewed <time dateTime={report.reviewedAt}>{formatDate(report.reviewedAt)}</time>
            </p>
          )}
          {report.clinicalNotes && <p className="clinical-notes">{report.clinicalNotes}</p>}
        </section>
      ) : null}

      {urgency === 'EMERGENCY' ? null : result ? (
        <PredictionResultView result={result} />
      ) : (
        <section className="panel">
          <EmptyState title="No result" body="No prediction is available for this assessment." />
        </section>
      )}
    </>
  );
}
