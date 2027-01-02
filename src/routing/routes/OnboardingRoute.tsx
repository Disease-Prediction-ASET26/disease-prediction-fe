import type { FormEvent } from 'react';
import { useId, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useProfile } from '../../application/ProfileContext';
import { readPendingInvitation } from '../../application/pendingInvitation';
import { LoadingView } from '../guards/LoadingView';
import { ProfileLoadError } from '../guards/ProfileLoadError';
import { PATHS, readRedirectTarget } from '../paths';

/** Yesterday in UTC, matching the backend's date-of-birth validation. */
function latestBirthDate(today: Date = new Date()): string {
  const yesterday = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 1),
  );
  return yesterday.toISOString().slice(0, 10);
}

/**
 * `/onboarding` — first login (MDD Iteration 6). Hanko only knows the email; this form creates the
 * patient profile and records consent (FR-G1, UC1 step 1) with `POST /api/me`.
 */
export function OnboardingRoute() {
  const { status, profile, createProfile } = useProfile();
  const location = useLocation();
  const id = useId();
  const [fullName, setFullName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  if (status === 'ready' && profile) {
    return <Navigate to={readRedirectTarget(location.state)} replace />;
  }
  if (status === 'none' || status === 'loading') return <LoadingView />;
  if (status === 'error') return <ProfileLoadError />;
  // MDD Iteration 12c: someone who opened an invitation link accepts it instead of onboarding as
  // a patient.
  if (readPendingInvitation()) return <Navigate to={PATHS.inviteAccept} replace />;

  const maxBirthDate = latestBirthDate();
  const invalidBirthDate =
    dateOfBirth !== '' &&
    Number(dateOfBirth.replaceAll('-', '')) > Number(maxBirthDate.replaceAll('-', ''));
  const canSubmit = fullName.trim().length > 0 && consent && !invalidBirthDate && !submitting;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await createProfile({
        fullName: fullName.trim(),
        dateOfBirth: dateOfBirth === '' ? null : dateOfBirth,
        consentGranted: true,
      });
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Your profile could not be saved.');
      setSubmitting(false);
    }
  };

  return (
    <main className="narrow-page onboarding-page">
      <h1>Complete your profile</h1>
      <p className="lede">
        One step before your first assessment. Your name and date of birth are stored encrypted.
      </p>
      <form
        className="form-card"
        onSubmit={(event) => void handleSubmit(event)}
        noValidate
        aria-busy={submitting}
      >
        <div className="field">
          <label htmlFor={`${id}-name`}>Full name</label>
          <input
            id={`${id}-name`}
            type="text"
            autoComplete="name"
            maxLength={255}
            required
            value={fullName}
            disabled={submitting}
            onChange={(event) => setFullName(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-dob`}>Date of birth (optional)</label>
          <input
            id={`${id}-dob`}
            type="date"
            autoComplete="bday"
            max={maxBirthDate}
            value={dateOfBirth}
            disabled={submitting}
            aria-invalid={invalidBirthDate || undefined}
            aria-describedby={invalidBirthDate ? `${id}-dob-error` : undefined}
            onChange={(event) => setDateOfBirth(event.target.value)}
          />
          {invalidBirthDate && (
            <p id={`${id}-dob-error`} className="field-error">
              Enter a date before today.
            </p>
          )}
        </div>
        <div className="field consent-field">
          <input
            id={`${id}-consent`}
            type="checkbox"
            checked={consent}
            disabled={submitting}
            aria-describedby={`${id}-consent-hint`}
            onChange={(event) => setConsent(event.target.checked)}
          />
          <label htmlFor={`${id}-consent`}>
            I consent to the processing of my health data to assess my symptoms.
          </label>
          <p id={`${id}-consent-hint`} className="field-hint">
            Required to use the symptom checker. You can withdraw consent at any time on your
            account page.
          </p>
        </div>
        <div className="form-actions">
          <button type="submit" disabled={!canSubmit}>
            {submitting ? 'Saving…' : 'Save and continue'}
          </button>
        </div>
      </form>
      {submitError && (
        <div className="message message-error" role="alert">
          <p>{submitError}</p>
        </div>
      )}
    </main>
  );
}
