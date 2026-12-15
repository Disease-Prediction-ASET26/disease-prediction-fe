import { sampleInvitations, sampleOverview, sampleUsers } from '../test/mocks/adminHandlers';
import { patientProfile, problem } from '../test/mocks/fixtures';
import { ApiProblemError, NetworkError } from './errors';
import { HttpAdminApiClient } from './HttpAdminApiClient';
import { HttpProfileApiClient } from './HttpProfileApiClient';

function respond(status: number, body: unknown) {
  return vi.fn<typeof fetch>(() =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  );
}

const page = (items: unknown[]) => ({ items, page: 0, size: 20, total: items.length });

describe('HttpAdminApiClient (MDD Iteration 12c)', () => {
  it('lists invitations, with the status filter only when one is chosen', async () => {
    const fetchFn = respond(200, sampleInvitations);
    const client = new HttpAdminApiClient(fetchFn, 'http://backend.test');

    await expect(client.listInvitations()).resolves.toEqual(sampleInvitations);
    await client.listInvitations('EXPIRED');

    expect(fetchFn.mock.calls[0][0]).toBe('http://backend.test/api/admin/invitations');
    expect(fetchFn.mock.calls[1][0]).toBe(
      'http://backend.test/api/admin/invitations?status=EXPIRED',
    );
  });

  it('sends an invitation and the id-based actions to their paths', async () => {
    const fetchFn = respond(200, sampleInvitations[0]);
    const client = new HttpAdminApiClient(fetchFn, '');

    await client.createInvitation({ email: 'a@example.com', fullName: 'A', role: 'ADMIN' });
    await client.resendInvitation('id/1');
    await client.revokeInvitation('id-2');

    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('/api/admin/invitations');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      email: 'a@example.com',
      fullName: 'A',
      role: 'ADMIN',
    });
    expect(fetchFn.mock.calls[1][0]).toBe('/api/admin/invitations/id%2F1/resend');
    expect(fetchFn.mock.calls[2][0]).toBe('/api/admin/invitations/id-2/revoke');
  });

  it('builds the user query from the set filters only', async () => {
    const fetchFn = respond(200, page(sampleUsers));
    const client = new HttpAdminApiClient(fetchFn, '');

    await client.listUsers({ q: '  ana  ', role: 'DOCTOR', page: 2, size: 20 });
    await client.listUsers({ q: '   ' });

    expect(fetchFn.mock.calls[0][0]).toBe('/api/admin/users?q=ana&role=DOCTOR&page=2&size=20');
    expect(fetchFn.mock.calls[1][0]).toBe('/api/admin/users');
  });

  it('deactivates with the reason, reactivates and verifies', async () => {
    const fetchFn = respond(200, sampleUsers[1]);
    const client = new HttpAdminApiClient(fetchFn, '');

    await client.deactivateUser('u1', 'Spam');
    await client.reactivateUser('u1');
    await client.verifyDoctor('u1');

    expect(fetchFn.mock.calls[0][0]).toBe('/api/admin/users/u1/deactivate');
    expect(JSON.parse(String(fetchFn.mock.calls[0][1]?.body))).toEqual({ reason: 'Spam' });
    expect(fetchFn.mock.calls[1][0]).toBe('/api/admin/users/u1/reactivate');
    expect(fetchFn.mock.calls[1][1]?.body).toBeUndefined();
    expect(fetchFn.mock.calls[2][0]).toBe('/api/admin/doctors/u1/verify');
  });

  it('reads the audit page and the overview', async () => {
    const audit = respond(200, page([]));
    await new HttpAdminApiClient(audit, '').listAuditEvents({ outcome: 'DENIED', page: 1 });
    expect(audit.mock.calls[0][0]).toBe('/api/admin/audit-events?outcome=DENIED&page=1');

    const overview = respond(200, sampleOverview);
    await expect(new HttpAdminApiClient(overview, '').getOverview()).resolves.toEqual(
      sampleOverview,
    );
  });

  it('maps problems, server errors and unexpected bodies', async () => {
    const refused = new HttpAdminApiClient(respond(409, problem(409, 'last-admin')), '');
    await expect(refused.deactivateUser('u1', 'x')).rejects.toMatchObject({
      code: 'last-admin',
      message: 'The last active administrator cannot be deactivated.',
    });
    await expect(refused.deactivateUser('u1', 'x')).rejects.toBeInstanceOf(ApiProblemError);

    await expect(new HttpAdminApiClient(respond(503, {}), '').getOverview()).rejects.toBeInstanceOf(
      NetworkError,
    );
    await expect(
      new HttpAdminApiClient(respond(200, { activePatients: 'many' }), '').getOverview(),
    ).rejects.toBeInstanceOf(NetworkError);
    await expect(
      new HttpAdminApiClient(respond(200, [{ id: 1 }]), '').listInvitations(),
    ).rejects.toBeInstanceOf(NetworkError);
  });
});

describe('HttpProfileApiClient.acceptInvitation (MDD Iteration 12c)', () => {
  it('posts the token and returns the new profile', async () => {
    const doctor = { ...patientProfile, role: 'DOCTOR', status: 'ACTIVE', doctorVerified: false };
    const fetchFn = respond(201, doctor);

    const created = await new HttpProfileApiClient(fetchFn, '').acceptInvitation({
      token: 'abc',
      licenseNumber: 'LIC-1',
    });

    expect(created.doctorVerified).toBe(false);
    expect(fetchFn.mock.calls[0][0]).toBe('/api/me/invitation');
    expect(JSON.parse(String(fetchFn.mock.calls[0][1]?.body))).toEqual({
      token: 'abc',
      licenseNumber: 'LIC-1',
    });
  });

  it('maps the invitation problems to their messages', async () => {
    const client = new HttpProfileApiClient(
      respond(403, problem(403, 'invitation-email-mismatch')),
      '',
    );
    await expect(client.acceptInvitation({ token: 'abc' })).rejects.toMatchObject({
      message: 'Sign in with the email address the invitation was sent to.',
    });
  });

  it('rejects a profile with an unknown account status', async () => {
    const client = new HttpProfileApiClient(
      respond(200, { ...patientProfile, status: 'BANNED' }),
      '',
    );
    await expect(client.getProfile()).rejects.toBeInstanceOf(NetworkError);
  });
});
