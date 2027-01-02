import { Link } from 'react-router-dom';
import { useProfile } from '../../application/ProfileContext';
import type { IconName } from '../../components/ui/Icon';
import { Icon } from '../../components/ui/Icon';
import { Badge, EmptyState, PageHeader } from '../../components/ui/Layout';
import type { Profile } from '../../domain/profile';
import { initialsOf } from '../navigation';
import { PATHS } from '../paths';

interface UpcomingPageProps {
  title: string;
  description: string;
  emptyTitle: string;
  emptyBody: string;
  icon: IconName;
}

function UpcomingPage({ title, description, emptyTitle, emptyBody, icon }: UpcomingPageProps) {
  return (
    <main>
      <PageHeader title={title} description={description} />
      <section className="panel" aria-label={title}>
        <EmptyState icon={icon} title={emptyTitle} body={emptyBody} />
      </section>
    </main>
  );
}

const NOT_YET = 'This part of Pocket Doc is not available yet.';

export function DoctorDashboard({ profile }: { profile: Profile }) {
  if (profile.doctorVerified === false) {
    return (
      <main>
        <PageHeader
          title="Doctor dashboard"
          description="Your doctor account is set up."
        />
        <section className="panel" aria-label="Verification">
          <EmptyState
            icon="clock"
            title="Waiting for verification"
            body="An administrator checks your licence number. Patient reports reach you once your account is verified."
          />
        </section>
      </main>
    );
  }
  return (
    <main>
      <PageHeader
        title="Doctor dashboard"
        description="Review patient assessments sent to you and prepare for consultations."
      />
      <section className="panel dashboard-action" aria-labelledby="doctor-inbox-heading">
        <div>
          <h2 id="doctor-inbox-heading">Assessment inbox</h2>
          <p>Review reports sent to you by patients</p>
        </div>
        <Link className="button primary" to={PATHS.doctorAssessments}>
          Open assessment inbox
        </Link>
      </section>
    </main>
  );
}

export function DoctorProfileRoute() {
  const { profile } = useProfile();
  if (!profile) return null;
  return (
    <main>
      <PageHeader
        title="Doctor profile"
        description="Professional information shown to patients and administrators."
      />
      <section className="profile-card" aria-label="Your profile">
        <div className="profile-hero">
          <span className="large-avatar" aria-hidden="true">
            {initialsOf(profile.fullName, profile.email)}
          </span>
          <div>
            <h2>{profile.fullName}</h2>
            <p>{profile.email}</p>
            {profile.clinic && <p>{profile.clinic}</p>}
            <Badge tone="blue">
              <Icon name="doctor" size={13} /> Doctor
            </Badge>
          </div>
        </div>
        <p className="profile-note">
          <Icon name={profile.doctorVerified ? 'check' : 'clock'} size={16} />{' '}
          {profile.doctorVerified
            ? 'Your licence is verified, so patient reports can reach you.'
            : 'An administrator has not verified your licence yet. Patient reports reach you once it is verified.'}
        </p>
      </section>
    </main>
  );
}

export function AdminModelRoute() {
  return (
    <UpcomingPage
      title="AI model"
      description="Review the active prediction model and its deployment status."
      icon="brain"
      emptyTitle="Model details are not available yet"
      emptyBody={`${NOT_YET} The prediction service does not expose its model version and status to the backend yet.`}
    />
  );
}
