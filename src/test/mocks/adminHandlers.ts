import { http, HttpResponse } from 'msw';
import type {
  AdminOverview,
  AdminUser,
  AuditEvent,
  CreateInvitationRequest,
  Invitation,
} from '../../domain/admin';
import type { AcceptInvitationRequest } from '../../domain/profile';
import { TEST_TOKEN } from '../FakeAuthClient';
import { patientProfile, problem } from './fixtures';
import { backend } from './handlers';

/**
 * The admin API of the fake backend (MDD Iteration 12c). Behaves like the real one for the cases
 * the tests need; placeholder people only.
 */

export const ADMIN_ID = '00000000-0000-4000-8000-0000000000a1';
/** A fake invitation token: the shape of the backend's tokens, obviously not a secret. */
export const VALID_INVITATION_TOKEN = 'test-invitation-'.padEnd(43, '0');

export const sampleInvitations: Invitation[] = [
  {
    id: '00000000-0000-4000-8000-0000000000b1',
    email: 'dr.pending@example.com',
    fullName: 'Dr Pending',
    role: 'DOCTOR',
    specialty: 'Cardiology',
    status: 'PENDING',
    invitedBy: ADMIN_ID,
    createdAt: '2026-12-01T09:00:00Z',
    expiresAt: '2026-12-08T09:00:00Z',
  },
  {
    id: '00000000-0000-4000-8000-0000000000b2',
    email: 'admin.joined@example.com',
    fullName: 'Joined Admin',
    role: 'ADMIN',
    status: 'ACCEPTED',
    invitedBy: ADMIN_ID,
    createdAt: '2026-11-20T09:00:00Z',
    expiresAt: '2026-11-27T09:00:00Z',
    acceptedAt: '2026-11-21T10:00:00Z',
  },
];

export const sampleUsers: AdminUser[] = [
  {
    id: ADMIN_ID,
    email: 'admin@example.com',
    fullName: 'Ada Admin',
    role: 'ADMIN',
    status: 'ACTIVE',
    createdAt: '2026-11-01T09:00:00Z',
  },
  {
    id: '00000000-0000-4000-8000-0000000000c1',
    email: 'dr.new@example.com',
    fullName: 'Dr New',
    role: 'DOCTOR',
    status: 'ACTIVE',
    createdAt: '2026-12-02T09:00:00Z',
    specialty: 'Neurology',
    licenseNumber: 'LIC-NEW-1',
    doctorVerified: false,
  },
  {
    id: '00000000-0000-4000-8000-0000000000c2',
    email: 'dr.verified@example.com',
    fullName: 'Dr Verified',
    role: 'DOCTOR',
    status: 'ACTIVE',
    createdAt: '2026-11-15T09:00:00Z',
    specialty: 'Cardiology',
    licenseNumber: 'LIC-OK-2',
    doctorVerified: true,
  },
  {
    id: '00000000-0000-4000-8000-0000000000d1',
    email: 'paula.patient@example.com',
    fullName: 'Paula Patient',
    role: 'PATIENT',
    status: 'ACTIVE',
    createdAt: '2026-11-10T09:00:00Z',
  },
];

export const sampleAuditEvents: AuditEvent[] = [
  {
    id: '00000000-0000-4000-8000-0000000000e1',
    occurredAt: '2026-12-06T10:00:00Z',
    actorUserId: '00000000-0000-4000-8000-0000000000d1',
    actorRole: 'PATIENT',
    action: 'CREATE',
    resourceType: 'ASSESSMENT',
    outcome: 'DENIED',
    reasonCode: 'consent-required',
  },
  {
    id: '00000000-0000-4000-8000-0000000000e2',
    occurredAt: '2026-12-06T09:00:00Z',
    actorUserId: ADMIN_ID,
    actorRole: 'ADMIN',
    action: 'UPDATE',
    resourceType: 'USER_ACCOUNT',
    resourceId: '00000000-0000-4000-8000-0000000000d1',
    outcome: 'ALLOWED',
  },
];

export const sampleOverview: AdminOverview = {
  activePatients: 12,
  verifiedDoctors: 3,
  unverifiedDoctors: 1,
  activeAdministrators: 2,
  deactivatedAccounts: 1,
  pendingInvitations: 4,
  assessmentsLast7Days: 27,
  unroutedReports: 5,
  deniedAccessesLast7Days: 6,
};

/** State of the fake admin backend; `resetAdminBackend` runs after each test. */
export const adminBackend = {
  invitations: [] as Invitation[],
  users: [] as AdminUser[],
  audit: [] as AuditEvent[],
  overview: { ...sampleOverview },
  /** The role the valid invitation token creates. */
  invitationRole: 'DOCTOR' as 'DOCTOR' | 'ADMIN',
  requests: [] as { method: string; path: string; body: unknown }[],
};

export function resetAdminBackend() {
  adminBackend.invitations = sampleInvitations.map((item) => ({ ...item }));
  adminBackend.users = sampleUsers.map((item) => ({ ...item }));
  adminBackend.audit = sampleAuditEvents.map((item) => ({ ...item }));
  adminBackend.overview = { ...sampleOverview };
  adminBackend.invitationRole = 'DOCTOR';
  adminBackend.requests = [];
}
resetAdminBackend();

const json = (body: unknown, status = 200) => HttpResponse.json(body as object, { status });
const fail = (status: number, code: string) => json(problem(status, code), status);

/** No valid token → 401; not an administrator → 403, like the backend's security chain. */
function guard(request: Request) {
  if (request.headers.get('Authorization') !== `Bearer ${TEST_TOKEN}`) {
    return fail(401, 'unauthorized');
  }
  if (backend.profile?.status === 'DEACTIVATED') return fail(403, 'account-deactivated');
  if (backend.profile?.role !== 'ADMIN') return fail(403, 'forbidden');
  return null;
}

async function record(request: Request) {
  const url = new URL(request.url);
  const body =
    request.method === 'GET'
      ? null
      : await request
          .clone()
          .json()
          .catch(() => null);
  adminBackend.requests.push({
    method: request.method,
    path: `${url.pathname}${url.search}`,
    body,
  });
}

function page<T>(items: T[], url: URL) {
  const pageNumber = Number(url.searchParams.get('page') ?? 0);
  const size = Number(url.searchParams.get('size') ?? 20);
  return {
    items: items.slice(pageNumber * size, pageNumber * size + size),
    page: pageNumber,
    size,
    total: items.length,
  };
}

function findInvitation(id: unknown) {
  return adminBackend.invitations.find((item) => item.id === id);
}

function findUser(id: unknown) {
  return adminBackend.users.find((item) => item.id === id);
}

export const adminHandlers = [
  http.get('*/api/admin/invitations', async ({ request }) => {
    const denied = guard(request);
    if (denied) return denied;
    await record(request);
    const status = new URL(request.url).searchParams.get('status');
    return json(adminBackend.invitations.filter((item) => !status || item.status === status));
  }),
  http.post('*/api/admin/invitations', async ({ request }) => {
    const denied = guard(request);
    if (denied) return denied;
    await record(request);
    const body = (await request.json()) as CreateInvitationRequest;
    if (adminBackend.users.some((user) => user.email === body.email)) {
      return fail(409, 'account-exists');
    }
    if (body.role === 'DOCTOR' && !body.specialty) return fail(400, 'invalid-invitation');
    const invitation: Invitation = {
      id: `00000000-0000-4000-8000-${String(adminBackend.invitations.length + 100).padStart(12, '0')}`,
      email: body.email,
      fullName: body.fullName,
      role: body.role,
      specialty: body.specialty ?? null,
      clinic: body.clinic ?? null,
      status: 'PENDING',
      invitedBy: ADMIN_ID,
      createdAt: '2026-12-07T09:00:00Z',
      expiresAt: '2026-12-14T09:00:00Z',
    };
    adminBackend.invitations = [invitation, ...adminBackend.invitations];
    return json(invitation, 201);
  }),
  http.post('*/api/admin/invitations/:id/:action', async ({ request, params }) => {
    const denied = guard(request);
    if (denied) return denied;
    await record(request);
    const invitation = findInvitation(params.id);
    if (!invitation) return fail(404, 'invitation-not-found');
    if (invitation.status !== 'PENDING' && invitation.status !== 'EXPIRED') {
      return fail(409, 'invitation-not-pending');
    }
    if (params.action === 'revoke') invitation.status = 'REVOKED';
    else {
      invitation.status = 'PENDING';
      invitation.expiresAt = '2026-12-14T09:00:00Z';
    }
    return json(invitation);
  }),
  http.get('*/api/admin/users', async ({ request }) => {
    const denied = guard(request);
    if (denied) return denied;
    await record(request);
    const url = new URL(request.url);
    const role = url.searchParams.get('role');
    const status = url.searchParams.get('status');
    const q = url.searchParams.get('q')?.toLowerCase();
    const matching = adminBackend.users.filter(
      (user) =>
        (!role || user.role === role) &&
        (!status || user.status === status) &&
        (!q || user.fullName.toLowerCase().includes(q) || user.email.toLowerCase().includes(q)),
    );
    return json(page(matching, url));
  }),
  http.post('*/api/admin/users/:id/deactivate', async ({ request, params }) => {
    const denied = guard(request);
    if (denied) return denied;
    await record(request);
    const user = findUser(params.id);
    if (!user) return fail(404, 'user-not-found');
    if (user.id === backend.profile?.id) return fail(409, 'self-deactivation');
    if (user.status === 'DEACTIVATED') return fail(409, 'account-status-unchanged');
    const { reason } = (await request.json()) as { reason?: string };
    if (!reason?.trim()) return fail(400, 'invalid-deactivation');
    Object.assign(user, {
      status: 'DEACTIVATED',
      statusReason: reason,
      statusChangedAt: '2026-12-07T10:00:00Z',
    });
    return json(user);
  }),
  http.post('*/api/admin/users/:id/reactivate', async ({ request, params }) => {
    const denied = guard(request);
    if (denied) return denied;
    await record(request);
    const user = findUser(params.id);
    if (!user) return fail(404, 'user-not-found');
    if (user.status === 'ACTIVE') return fail(409, 'account-status-unchanged');
    Object.assign(user, { status: 'ACTIVE', statusReason: null });
    return json(user);
  }),
  http.post('*/api/admin/doctors/:id/verify', async ({ request, params }) => {
    const denied = guard(request);
    if (denied) return denied;
    await record(request);
    const user = findUser(params.id);
    if (!user) return fail(404, 'user-not-found');
    if (user.role !== 'DOCTOR') return fail(409, 'not-a-doctor');
    user.doctorVerified = true;
    return json(user);
  }),
  http.get('*/api/admin/audit-events', async ({ request }) => {
    const denied = guard(request);
    if (denied) return denied;
    await record(request);
    const url = new URL(request.url);
    const filters = ['action', 'resourceType', 'outcome', 'actorUserId'] as const;
    const matching = adminBackend.audit.filter((event) =>
      filters.every((key) => {
        const wanted = url.searchParams.get(key);
        return !wanted || event[key] === wanted;
      }),
    );
    return json(page(matching, url));
  }),
  http.get('*/api/admin/overview', async ({ request }) => {
    const denied = guard(request);
    if (denied) return denied;
    await record(request);
    return json(adminBackend.overview);
  }),
  // Public, like the backend: no session needed.
  http.post('*/api/invitations/lookup', async ({ request }) => {
    await record(request);
    const { token } = (await request.json()) as { token?: string };
    if (token !== VALID_INVITATION_TOKEN) return fail(400, 'invitation-invalid');
    return json({
      role: adminBackend.invitationRole,
      email:
        adminBackend.invitationRole === 'DOCTOR'
          ? 'dr.invited@example.com'
          : 'new.admin@example.com',
      expiresAt: '2026-12-14T09:00:00Z',
    });
  }),
  http.post('*/api/me/invitation', async ({ request }) => {
    if (request.headers.get('Authorization') !== `Bearer ${TEST_TOKEN}`) {
      return fail(401, 'unauthorized');
    }
    await record(request);
    if (backend.profile) return fail(409, 'account-exists');
    const body = (await request.json()) as AcceptInvitationRequest;
    if (body.token !== VALID_INVITATION_TOKEN) return fail(400, 'invitation-invalid');
    if (adminBackend.invitationRole === 'DOCTOR' && !body.licenseNumber) {
      return fail(400, 'invalid-profile');
    }
    backend.profile = {
      ...patientProfile,
      role: adminBackend.invitationRole,
      fullName: body.fullName ?? 'Invited Person',
      dateOfBirth: null,
      consentGranted: false,
      status: 'ACTIVE',
      doctorVerified: adminBackend.invitationRole === 'DOCTOR' ? false : null,
    };
    return json(backend.profile, 201);
  }),
];
