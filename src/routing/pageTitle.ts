import { matchPath } from 'react-router-dom';
import type { Role } from '../domain/profile';
import { PATHS } from './paths';

// Keep identifiers and invitation tokens out of the browser title and history UI.
const titles: [string, string][] = [
  [PATHS.login, 'Sign in'],
  [PATHS.onboarding, 'Set up your account'],
  [PATHS.inviteAccept, 'Accept invitation'],
  [PATHS.invite, 'Invitation'],
  [PATHS.account, 'Your account'],
  [PATHS.assessment, 'New assessment'],
  [PATHS.result, 'Your assessment'],
  [PATHS.emergency, 'Emergency advice'],
  [PATHS.reports, 'My reports'],
  [PATHS.reportDetail, 'Assessment report'],
  [PATHS.appointments, 'Appointments'],
  [PATHS.doctorAssessments, 'Assessment inbox'],
  [PATHS.doctorAssessmentDetail, 'Patient assessment'],
  [PATHS.doctorSchedule, 'Schedule'],
  [PATHS.doctorProfile, 'Doctor profile'],
  [PATHS.adminInvitations, 'Invitations'],
  [PATHS.adminDoctors, 'Doctors'],
  [PATHS.adminUsers, 'Users'],
  [PATHS.adminModel, 'AI model'],
  [PATHS.adminAudit, 'Access audit'],
];

export function pageTitle(pathname: string, role?: Role): string {
  if (pathname === PATHS.home) return role === 'DOCTOR' ? 'Dashboard' : role ? 'Overview' : 'Home';
  return titles.find(([path]) => matchPath({ path, end: true }, pathname))?.[1] ?? 'Page not found';
}
