import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import type { Profile } from '../domain/profile';
import { readPendingInvitation, savePendingInvitation } from '../application/pendingInvitation';
import {
  ADMIN_ID,
  VALID_INVITATION_TOKEN,
  adminBackend,
  sampleOverview,
} from '../test/mocks/adminHandlers';
import { patientProfile, problem } from '../test/mocks/fixtures';
import { backend } from '../test/mocks/handlers';
import { server } from '../test/mocks/server';
import { FakeAuthClient } from '../test/FakeAuthClient';
import { renderApp } from '../test/renderRouter';
import { PATHS } from './paths';

/**
 * MDD Iteration 12c: the admin console, the invitation link and the account states. Real route
 * table, providers and HTTP clients; the backend is MSW (`adminHandlers`).
 */

const admin: Profile = {
  ...patientProfile,
  id: ADMIN_ID,
  email: 'admin@example.com',
  fullName: 'Ada Admin',
  role: 'ADMIN',
  dateOfBirth: null,
  consentGranted: false,
  status: 'ACTIVE',
};

const renderAsAdmin = (path: string) => {
  backend.profile = admin;
  return renderApp({ entries: [path], authStatus: 'authenticated', profile: admin });
};

/** The list item that contains `text`, looked up fresh: the pages reload their lists after a change. */
const rowWith = async (listName: string, text: string) => {
  const list = await screen.findByRole('list', { name: listName });
  return within(list).getByText(text).closest('li') as HTMLElement;
};

const lastRequest = (method: string, path: string) =>
  [...adminBackend.requests].reverse().find((r) => r.method === method && r.path.startsWith(path));

describe('admin console (integration)', () => {
  it('the overview shows the counts and links to the pages that act on them', async () => {
    renderAsAdmin(PATHS.home);
    const stats = await screen.findByRole('list', { name: 'System overview' });
    expect(within(stats).getByText('Waiting for verification').nextSibling).toHaveTextContent(
      String(sampleOverview.unverifiedDoctors),
    );
    expect(within(stats).getByText('Unrouted reports').nextSibling).toHaveTextContent('5');
    expect(within(stats).getByRole('link', { name: /Links not used yet/ })).toHaveAttribute(
      'href',
      PATHS.adminInvitations,
    );
  });

  describe('invitations', () => {
    it('lists the invitations with their status', async () => {
      renderAsAdmin(PATHS.adminInvitations);
      const list = await screen.findByRole('list', { name: 'Invitations' });
      const rows = within(list).getAllByRole('listitem');
      expect(rows[0]).toHaveTextContent('Dr Pending');
      expect(rows[0]).toHaveTextContent('Cardiology');
      expect(rows[0]).toHaveTextContent('Pending');
      expect(rows[1]).toHaveTextContent('Accepted');
      expect(within(rows[1]).queryByRole('button', { name: /Resend/ })).not.toBeInTheDocument();
    });

    it('invites a doctor, who needs a specialty', async () => {
      renderAsAdmin(PATHS.adminInvitations);
      await screen.findByRole('list', { name: 'Invitations' });
      const send = screen.getByRole('button', { name: /Send invitation/ });

      await userEvent.type(screen.getByLabelText('Email'), 'dr.ion@example.com');
      await userEvent.type(screen.getByLabelText('Full name'), 'Dr Ion');
      expect(send).toBeDisabled();
      await userEvent.selectOptions(screen.getByLabelText('Specialty'), 'Neurology');
      expect(screen.getByLabelText('Clinic')).toHaveValue(
        'Demo Clinic Copou, Strada Exemplu 1, Iași (fictional)',
      );
      await userEvent.selectOptions(screen.getByLabelText('Clinic'), 'Enter another clinic');
      expect(send).toBeDisabled();
      await userEvent.type(
        screen.getByLabelText('Public clinic name and address'),
        'Test Clinic, 2 Example Road',
      );
      await userEvent.click(send);

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Invitation sent to dr.ion@example.com.',
      );
      expect(lastRequest('POST', '/api/admin/invitations')?.body).toEqual({
        email: 'dr.ion@example.com',
        fullName: 'Dr Ion',
        role: 'DOCTOR',
        specialty: 'Neurology',
        clinic: 'Test Clinic, 2 Example Road',
      });
      const list = await screen.findByRole('list', { name: 'Invitations' });
      await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(3));
      expect(screen.getByLabelText('Email')).toHaveValue('');
    });

    it('invites an administrator without a specialty', async () => {
      renderAsAdmin(PATHS.adminInvitations);
      await screen.findByRole('list', { name: 'Invitations' });

      await userEvent.selectOptions(screen.getByLabelText('Role'), 'ADMIN');
      expect(screen.queryByLabelText('Clinic')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Specialty')).not.toBeInTheDocument();
      await userEvent.type(screen.getByLabelText('Email'), 'mara@example.com');
      await userEvent.type(screen.getByLabelText('Full name'), 'Mara');
      await userEvent.click(screen.getByRole('button', { name: /Send invitation/ }));

      await screen.findByText('Invitation sent to mara@example.com.');
      expect(lastRequest('POST', '/api/admin/invitations')?.body).toEqual({
        email: 'mara@example.com',
        fullName: 'Mara',
        role: 'ADMIN',
      });
    });

    it('does not send an invitation with an invalid email address', async () => {
      renderAsAdmin(PATHS.adminInvitations);
      await screen.findByRole('list', { name: 'Invitations' });
      await userEvent.selectOptions(screen.getByLabelText('Role'), 'ADMIN');
      await userEvent.type(screen.getByLabelText('Email'), 'invalid-address');
      await userEvent.type(screen.getByLabelText('Full name'), 'Test Admin');
      await userEvent.click(screen.getByRole('button', { name: /Send invitation/ }));

      expect(screen.getByLabelText('Email')).toBeInvalid();
      expect(lastRequest('POST', '/api/admin/invitations')).toBeUndefined();
    });

    it('shows why an invitation was refused', async () => {
      renderAsAdmin(PATHS.adminInvitations);
      await screen.findByRole('list', { name: 'Invitations' });

      await userEvent.selectOptions(screen.getByLabelText('Role'), 'ADMIN');
      await userEvent.type(screen.getByLabelText('Email'), 'paula.patient@example.com');
      await userEvent.type(screen.getByLabelText('Full name'), 'Paula');
      await userEvent.click(screen.getByRole('button', { name: /Send invitation/ }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'An account already exists for this email address.',
      );
    });

    it('revokes and resends pending invitations', async () => {
      renderAsAdmin(PATHS.adminInvitations);
      const pending = () => rowWith('Invitations', 'Dr Pending');

      await userEvent.click(
        within(await pending()).getByRole('button', {
          name: 'Resend invitation to dr.pending@example.com',
        }),
      );
      await waitFor(() =>
        expect(lastRequest('POST', '/api/admin/invitations/')?.path).toMatch(/\/resend$/),
      );
      await userEvent.click(
        await within(await pending()).findByRole('button', {
          name: 'Revoke invitation to dr.pending@example.com',
        }),
      );

      await waitFor(async () => expect(await pending()).toHaveTextContent('Revoked'));
      expect(within(await pending()).queryByRole('button')).not.toBeInTheDocument();
    });
  });

  describe('doctors', () => {
    it('verifies a doctor who is waiting', async () => {
      renderAsAdmin(PATHS.adminDoctors);
      const waiting = await rowWith('Doctors', 'Dr New');
      expect(lastRequest('GET', '/api/admin/users')?.path).toContain('role=DOCTOR');
      expect(waiting).toHaveTextContent('Licence number: LIC-NEW-1');
      expect(waiting).toHaveTextContent('Waiting for verification');
      const verified = await rowWith('Doctors', 'Dr Verified');
      expect(within(verified).queryByRole('button', { name: /Verify/ })).not.toBeInTheDocument();

      await userEvent.click(within(waiting).getByRole('button', { name: 'Verify Dr New' }));

      await waitFor(async () =>
        expect(within(await rowWith('Doctors', 'Dr New')).getByText('Verified')).toBeVisible(),
      );
      expect(screen.queryByRole('button', { name: /Verify/ })).not.toBeInTheDocument();
    });
  });

  describe('users', () => {
    it('deactivates with a reason and reactivates', async () => {
      renderAsAdmin(PATHS.adminUsers);
      const paula = () => rowWith('Accounts', 'Paula Patient');

      await userEvent.click(
        within(await paula()).getByRole('button', { name: 'Deactivate Paula Patient' }),
      );
      const form = within(await paula()).getByRole('form', { name: 'Deactivate Paula Patient' });
      const confirm = within(form).getByRole('button', { name: 'Confirm deactivation' });
      expect(confirm).toBeDisabled();
      await userEvent.type(within(form).getByLabelText(/Reason/), 'Abusive messages');
      await userEvent.click(confirm);

      await waitFor(async () => expect(await paula()).toHaveTextContent('Abusive messages'));
      expect(lastRequest('POST', '/api/admin/users/')?.body).toEqual({
        reason: 'Abusive messages',
      });

      await userEvent.click(
        within(await paula()).getByRole('button', { name: 'Reactivate Paula Patient' }),
      );
      await waitFor(async () =>
        expect(
          within(await paula()).getByRole('button', { name: 'Deactivate Paula Patient' }),
        ).toBeVisible(),
      );
      expect(await paula()).not.toHaveTextContent('Abusive messages');
    });

    it('offers no deactivation of your own account', async () => {
      renderAsAdmin(PATHS.adminUsers);
      const list = await screen.findByRole('list', { name: 'Accounts' });
      const self = within(list).getByText('Ada Admin (you)').closest('li') as HTMLElement;
      expect(within(self).queryByRole('button')).not.toBeInTheDocument();
    });

    it('shows the backend refusing a deactivation', async () => {
      server.use(
        http.post('*/api/admin/users/:id/deactivate', () =>
          HttpResponse.json(problem(409, 'last-admin'), { status: 409 }),
        ),
      );
      renderAsAdmin(PATHS.adminUsers);
      const list = await screen.findByRole('list', { name: 'Accounts' });
      const doctor = within(list).getByText('Dr New').closest('li') as HTMLElement;

      await userEvent.click(within(doctor).getByRole('button', { name: 'Deactivate Dr New' }));
      expect(within(doctor).getByText(/another doctor of the same specialty/)).toBeVisible();
      await userEvent.type(within(doctor).getByLabelText(/Reason/), 'Left');
      await userEvent.click(within(doctor).getByRole('button', { name: 'Confirm deactivation' }));

      expect(await within(doctor).findByRole('alert')).toHaveTextContent(
        'The last active administrator cannot be deactivated.',
      );
    });

    it('searches and filters on the server', async () => {
      renderAsAdmin(PATHS.adminUsers);
      await screen.findByRole('list', { name: 'Accounts' });

      await userEvent.type(screen.getByLabelText('Search by name or email'), 'paula');
      await userEvent.click(screen.getByRole('button', { name: 'Search' }));
      await waitFor(() =>
        expect(
          within(screen.getByRole('list', { name: 'Accounts' })).getAllByRole('listitem'),
        ).toHaveLength(1),
      );
      expect(lastRequest('GET', '/api/admin/users')?.path).toContain('q=paula');

      await userEvent.selectOptions(screen.getByLabelText('Filter by role'), 'DOCTOR');
      expect(await screen.findByRole('heading', { name: 'No accounts found' })).toBeVisible();
    });
  });

  describe('access audit', () => {
    it('lists events with ids and codes only, and filters them', async () => {
      renderAsAdmin(PATHS.adminAudit);
      const list = await screen.findByRole('list', { name: 'Audit events' });
      const [denied] = within(list).getAllByRole('listitem');
      expect(denied).toHaveTextContent('Create · Assessment');
      expect(denied).toHaveTextContent('Reason: consent-required');
      expect(denied).toHaveTextContent('Denied');

      await userEvent.selectOptions(screen.getByLabelText('Filter by outcome'), 'ALLOWED');

      await waitFor(() =>
        expect(
          within(screen.getByRole('list', { name: 'Audit events' })).getAllByRole('listitem'),
        ).toHaveLength(1),
      );
      expect(lastRequest('GET', '/api/admin/audit-events')?.path).toContain('outcome=ALLOWED');
    });
  });

  it('is closed to doctors', () => {
    const doctor = { ...patientProfile, role: 'DOCTOR' as const, doctorVerified: true };
    backend.profile = doctor;
    renderApp({ entries: [PATHS.adminInvitations], authStatus: 'authenticated', profile: doctor });
    expect(
      screen.getByRole('heading', { name: 'This page is not part of your workspace' }),
    ).toBeVisible();
  });
});

describe('invitation link (integration)', () => {
  it('keeps the token, removes it from the address and asks to sign in', async () => {
    const { router } = renderApp({
      entries: [`/invite/${VALID_INVITATION_TOKEN}`],
      authStatus: 'anonymous',
      profile: null,
    });

    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.login));
    expect(readPendingInvitation()).toBe(VALID_INVITATION_TOKEN);
    expect(router.state.location.state).toEqual({ from: PATHS.inviteAccept });
  });

  it('a signed-in invitee without a profile accepts as a doctor and waits for verification', async () => {
    backend.profile = null;
    const { router } = renderApp({
      entries: [`/invite/${VALID_INVITATION_TOKEN}`],
      authStatus: 'authenticated',
    });

    await screen.findByRole('heading', { name: 'Accept your invitation' });
    expect(router.state.location.pathname).toBe(PATHS.inviteAccept);
    await userEvent.type(screen.getByLabelText('Licence number'), 'LIC-77');
    await userEvent.type(screen.getByLabelText('Full name (optional)'), 'Dr Ana Ionescu');
    await userEvent.click(screen.getByRole('button', { name: 'Accept invitation' }));

    expect(await screen.findByRole('heading', { name: 'Waiting for verification' })).toBeVisible();
    expect(router.state.location.pathname).toBe(PATHS.home);
    expect(lastRequest('POST', '/api/me/invitation')?.body).toEqual({
      token: VALID_INVITATION_TOKEN,
      fullName: 'Dr Ana Ionescu',
      licenseNumber: 'LIC-77',
    });
    expect(readPendingInvitation()).toBeNull();
  });

  it('the sign-in page tells an invitee which email to use and to create an account', async () => {
    renderApp({
      entries: [`/invite/${VALID_INVITATION_TOKEN}`],
      auth: new FakeAuthClient(false),
      authStatus: 'anonymous',
      profile: null,
    });

    const note = await screen.findByRole('note');
    expect(screen.getByRole('heading', { name: 'Join Pocket Doc' })).toBeVisible();
    expect(note).toHaveTextContent('You are invited as doctor.');
    expect(note).toHaveTextContent('dr.invited@example.com');
    expect(note).toHaveTextContent('Create your account');
    const auth = document.querySelector('hanko-auth');
    expect(auth).toHaveAttribute('prefilled-email', 'dr.invited@example.com');
    expect(auth).toHaveAttribute('mode', 'registration');
  });

  it('waits for the invitation before showing sign-in', async () => {
    let release!: () => void;
    let requestStarted!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      requestStarted = resolve;
    });
    server.use(
      http.post('*/api/invitations/lookup', async () => {
        requestStarted();
        await pending;
        return HttpResponse.json({
          role: 'DOCTOR',
          email: 'dr.invited@example.com',
          expiresAt: '2027-01-09T09:00:00Z',
        });
      }),
    );
    renderApp({
      entries: [`/invite/${VALID_INVITATION_TOKEN}`],
      auth: new FakeAuthClient(false),
      authStatus: 'anonymous',
      profile: null,
    });

    await started;
    expect(await screen.findByRole('status')).toHaveTextContent('Checking your invitation');
    expect(document.querySelector('hanko-auth')).toBeNull();
    await act(async () => release());
    await screen.findByRole('note');
    expect(document.querySelector('hanko-auth')).toHaveAttribute('mode', 'registration');
  });

  it('an invited administrator is not asked for a licence number', async () => {
    adminBackend.invitationRole = 'ADMIN';
    backend.profile = null;
    savePendingInvitation(VALID_INVITATION_TOKEN);
    renderApp({ entries: [PATHS.inviteAccept], authStatus: 'authenticated' });

    expect(
      await screen.findByText('You were invited to join Pocket Doc as administrator.'),
    ).toBeVisible();
    expect(screen.queryByLabelText('Licence number')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Accept invitation' }));

    expect(await screen.findByRole('heading', { name: 'System overview' })).toBeVisible();
  });

  it('an invited doctor must give a licence number', async () => {
    backend.profile = null;
    savePendingInvitation(VALID_INVITATION_TOKEN);
    renderApp({ entries: [PATHS.inviteAccept], authStatus: 'authenticated' });

    expect(await screen.findByText('You were invited to join Pocket Doc as doctor.')).toBeVisible();
    const accept = screen.getByRole('button', { name: 'Accept invitation' });
    expect(accept).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Licence number'), 'LIC-9');
    expect(accept).toBeEnabled();
  });

  it('an invitee is sent from patient onboarding to the invitation', async () => {
    backend.profile = null;
    savePendingInvitation(VALID_INVITATION_TOKEN);
    const { router } = renderApp({ entries: [PATHS.onboarding], authStatus: 'authenticated' });

    await screen.findByRole('heading', { name: 'Accept your invitation' });
    expect(router.state.location.pathname).toBe(PATHS.inviteAccept);
  });

  it('an invalid or used link ends the invitation with a clear message', async () => {
    backend.profile = null;
    savePendingInvitation('x'.repeat(43));
    renderApp({ entries: [PATHS.inviteAccept], authStatus: 'authenticated' });

    await userEvent.type(await screen.findByLabelText('Licence number'), 'LIC-1');
    await userEvent.click(screen.getByRole('button', { name: 'Accept invitation' }));

    expect(await screen.findByRole('heading', { name: 'No invitation to accept' })).toBeVisible();
    expect(screen.getByText(/not valid any more/)).toBeVisible();
    expect(readPendingInvitation()).toBeNull();
  });

  it('a malformed link is refused without storing anything', async () => {
    await act(async () => {
      renderApp({ entries: ['/invite/not-a-token'], authStatus: 'anonymous', profile: null });
    });
    expect(
      screen.getByRole('heading', { name: 'This invitation link is not valid' }),
    ).toBeVisible();
    expect(readPendingInvitation()).toBeNull();
  });
});

describe('account states (integration)', () => {
  it('a deactivated account sees why instead of its pages', () => {
    const deactivated: Profile = { ...patientProfile, status: 'DEACTIVATED' };
    backend.profile = deactivated;
    renderApp({ entries: [PATHS.reports], authStatus: 'authenticated', profile: deactivated });

    expect(screen.getByRole('heading', { name: 'Your account is deactivated' })).toBeVisible();
    expect(screen.getByText(/Your data has not been deleted/)).toBeVisible();
  });

  it('a deactivated account sees it on the overview too', () => {
    const deactivated: Profile = { ...admin, status: 'DEACTIVATED' };
    backend.profile = deactivated;
    renderApp({ entries: [PATHS.home], authStatus: 'authenticated', profile: deactivated });

    expect(screen.getByRole('heading', { name: 'Your account is deactivated' })).toBeVisible();
  });

  it('an unverified doctor sees the verification status on their profile', () => {
    const doctor: Profile = { ...patientProfile, role: 'DOCTOR', doctorVerified: false };
    backend.profile = doctor;
    renderApp({ entries: [PATHS.doctorProfile], authStatus: 'authenticated', profile: doctor });

    expect(screen.getByText(/has not verified your licence yet/)).toBeVisible();
  });
});
