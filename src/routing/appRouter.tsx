import type { RouteObject } from 'react-router-dom';
import { createBrowserRouter } from 'react-router-dom';
import { RequireAuth } from './guards/RequireAuth';
import { RequirePatientConsent } from './guards/RequirePatientConsent';
import { RequireProfile } from './guards/RequireProfile';
import { RequireRole } from './guards/RequireRole';
import { PATHS } from './paths';
import { RootLayout } from './RootLayout';
import { AccountRoute } from './routes/AccountRoute';
import { AssessmentRoute } from './routes/AssessmentRoute';
import { DoctorAssessmentDetailRoute, DoctorAssessmentsRoute } from './routes/DoctorReportsRoute';
import { EmergencyRoute } from './routes/EmergencyRoute';
import { HomePage } from './routes/HomePage';
import { LoginRoute } from './routes/LoginRoute';
import { NotFoundPage } from './routes/NotFoundPage';
import { OnboardingRoute } from './routes/OnboardingRoute';
import { ReportDetailRoute } from './routes/ReportDetailRoute';
import { ReportsRoute } from './routes/ReportsRoute';
import { ResultRoute } from './routes/ResultRoute';
import { AdminAuditRoute } from './routes/admin/AdminAuditRoute';
import { AdminDoctorsRoute } from './routes/admin/AdminDoctorsRoute';
import { AdminInvitationsRoute } from './routes/admin/AdminInvitationsRoute';
import { AdminUsersRoute } from './routes/admin/AdminUsersRoute';
import { AcceptInvitationRoute, InviteLinkRoute } from './routes/InviteRoutes';
import { AppointmentsRoute, DoctorScheduleRoute } from './routes/AppointmentRoutes';
import { AdminModelRoute, DoctorProfileRoute } from './routes/workspaces';

/**
 * Route model → router configuration. Future views (FR-P4 specialty routing, FR-D1 doctor
 * portal) are added as further children of `RootLayout`.
 *
 * MDD Iteration 6: pathless guard routes. `RequireAuth` (session) → `RequireProfile` (onboarding
 * done) → `RequirePatientConsent` (UC1 step 1) wrap the views that call the API. Home, login and
 * the not-found page stay public.
 *
 * Pocket Doc app shell: `RequireRole` splits the patient, doctor and administrator workspaces. The
 * patient's stored reports need a profile but not an active consent (the backend allows reading
 * your own data after withdrawing consent); starting an assessment still needs consent.
 *
 * MDD Iteration 12c: the admin console pages, and the invitation link. `/invite/:token` is public
 * and only keeps the token; `/invite/accept` needs a session but no profile, like onboarding.
 */
export const appRoutes: RouteObject[] = [
  {
    path: PATHS.home,
    element: <RootLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: PATHS.login, element: <LoginRoute /> },
      { path: PATHS.invite, element: <InviteLinkRoute /> },
      {
        element: <RequireAuth />,
        children: [
          { path: PATHS.onboarding, element: <OnboardingRoute /> },
          { path: PATHS.inviteAccept, element: <AcceptInvitationRoute /> },
          {
            element: <RequireProfile />,
            children: [
              { path: PATHS.account, element: <AccountRoute /> },
              {
                element: <RequirePatientConsent />,
                children: [
                  { path: PATHS.assessment, element: <AssessmentRoute /> },
                  { path: PATHS.result, element: <ResultRoute /> },
                  { path: PATHS.emergency, element: <EmergencyRoute /> },
                ],
              },
              {
                element: <RequireRole roles={['PATIENT']} />,
                children: [
                  { path: PATHS.reports, element: <ReportsRoute /> },
                  { path: PATHS.reportDetail, element: <ReportDetailRoute /> },
                  { path: PATHS.appointments, element: <AppointmentsRoute /> },
                ],
              },
              {
                element: <RequireRole roles={['DOCTOR']} />,
                children: [
                  { path: PATHS.doctorAssessments, element: <DoctorAssessmentsRoute /> },
                  { path: PATHS.doctorAssessmentDetail, element: <DoctorAssessmentDetailRoute /> },
                  { path: PATHS.doctorSchedule, element: <DoctorScheduleRoute /> },
                  { path: PATHS.doctorProfile, element: <DoctorProfileRoute /> },
                ],
              },
              {
                element: <RequireRole roles={['ADMIN']} />,
                children: [
                  { path: PATHS.adminInvitations, element: <AdminInvitationsRoute /> },
                  { path: PATHS.adminDoctors, element: <AdminDoctorsRoute /> },
                  { path: PATHS.adminUsers, element: <AdminUsersRoute /> },
                  { path: PATHS.adminModel, element: <AdminModelRoute /> },
                  { path: PATHS.adminAudit, element: <AdminAuditRoute /> },
                ],
              },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(appRoutes);
}
