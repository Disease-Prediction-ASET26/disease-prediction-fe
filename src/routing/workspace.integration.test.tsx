import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import type { Role } from '../domain/profile';
import { patientProfile } from '../test/mocks/fixtures';
import { ASSESSMENTS_URL, backend } from '../test/mocks/handlers';
import { server } from '../test/mocks/server';
import { renderApp, renderAppAt } from '../test/renderRouter';
import { PATHS, reportPath } from './paths';

/**
 * Pocket Doc app shell: the workspace of each role, the patient's stored reports (backend MDD
 * Iteration 7) and the pages that have no API yet. Real route table, providers and HTTP client;
 * the backend is MSW.
 */
const renderAs = (role: Role, path: string) => {
  const profile = { ...patientProfile, role, fullName: 'Sam Lee' };
  backend.profile = profile;
  return renderApp({ entries: [path], authStatus: 'authenticated', profile });
};

const navLinks = () =>
  within(screen.getByRole('navigation', { name: 'Main' }))
    .getAllByRole('link')
    .map((link) => link.textContent);

describe('app shell and workspaces (integration)', () => {
  it('a patient sees the patient workspace and who is signed in', () => {
    renderAppAt(PATHS.assessment);

    expect(navLinks()).toEqual(['Overview', 'New assessment', 'My reports', 'Appointments']);
    const sidebar = screen.getByRole('complementary');
    const account = within(sidebar).getByRole('link', { name: 'Open your account' });
    expect(account).toHaveAttribute('href', PATHS.account);
    expect(within(account).getByText(patientProfile.fullName)).toBeInTheDocument();
    expect(within(account).getByText('Patient')).toBeInTheDocument();
    expect(within(sidebar).getByRole('button', { name: /Switch to .* theme/ })).toBeInTheDocument();
    expect(within(sidebar).getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.queryByText('Patient workspace')).not.toBeInTheDocument();
  });

  it.each(['DOCTOR', 'ADMIN'] as const)('shows %s account controls in the sidebar', (role) => {
    renderAs(role, PATHS.home);
    const sidebar = screen.getByRole('complementary');
    expect(within(sidebar).getByText('Sam Lee')).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: 'Open your account' })).toHaveAttribute(
      'href',
      PATHS.account,
    );
    expect(within(sidebar).getByRole('button', { name: /Switch to .* theme/ })).toBeInTheDocument();
    expect(screen.queryByText(/workspace$/i)).not.toBeInTheDocument();
  });

  it('before sign-in only the public pages are offered', async () => {
    await act(async () => {
      renderApp({ entries: [PATHS.home], authStatus: 'anonymous', profile: null });
    });

    expect(navLinks()).toEqual(['Home', 'Sign in']);
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
  });

  it('the mobile menu button opens and closes the navigation', async () => {
    renderAppAt(PATHS.home);
    const open = screen.getByRole('button', { name: 'Open navigation' });

    await userEvent.click(open);
    expect(open).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(screen.getAllByRole('button', { name: 'Close navigation' })[0]);
    expect(open).toHaveAttribute('aria-expanded', 'false');
  });

  it.each(['PATIENT', 'DOCTOR', 'ADMIN'] as const)(
    'opens account settings from the %s profile',
    async (role) => {
      const { router } = renderAs(role, PATHS.home);
      await userEvent.click(screen.getByRole('link', { name: 'Open your account' }));

      expect(router.state.location.pathname).toBe(PATHS.account);
      expect(screen.getByRole('link', { name: 'Open your account' })).toHaveAttribute(
        'aria-current',
        'page',
      );
    },
  );

  it('closes the mobile drawer when the account profile is selected, including on the account page', async () => {
    const { router } = renderAppAt(PATHS.home);
    const open = screen.getByRole('button', { name: 'Open navigation' });
    await userEvent.click(open);
    await userEvent.click(screen.getByRole('link', { name: 'Open your account' }));
    expect(router.state.location.pathname).toBe(PATHS.account);
    expect(open).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(open);
    await userEvent.click(screen.getByRole('link', { name: 'Open your account' }));
    expect(open).toHaveAttribute('aria-expanded', 'false');
  });

  it('lets patients retry loading recent assessments on the overview', async () => {
    server.use(
      http.get(ASSESSMENTS_URL, () => new HttpResponse(null, { status: 503 }), { once: true }),
    );
    renderAppAt(PATHS.home);

    expect(await screen.findByRole('alert')).toHaveTextContent(/unavailable/);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: /Migraine/ })).toBeVisible();
  });

  describe('patient reports', () => {
    it('does not show the previous profile’s cached reports after a new session starts', async () => {
      const { auth } = renderAppAt(PATHS.reports);
      expect(await screen.findByRole('link', { name: /Migraine/ })).toBeVisible();

      backend.profile = { ...patientProfile, id: 'another-patient', fullName: 'Another Patient' };
      backend.assessments = [];
      act(() => auth.completeLogin());

      expect(screen.queryByRole('link', { name: /Migraine/ })).not.toBeInTheDocument();
      expect(await screen.findByRole('heading', { name: 'No assessments yet' })).toBeVisible();
      expect(screen.queryByRole('link', { name: /Migraine/ })).not.toBeInTheDocument();
    });

    it('lists the stored assessments and opens one', async () => {
      const { router } = renderAppAt(PATHS.reports);

      const list = await screen.findByRole('list', { name: 'Assessments' });
      const rows = within(list).getAllByRole('link');
      expect(rows).toHaveLength(2);
      expect(rows[0]).toHaveTextContent('Migraine');
      expect(rows[0]).toHaveTextContent('Not sent');
      expect(rows[0]).toHaveTextContent('Urgent');
      expect(rows[1]).toHaveTextContent('Reviewed');
      expect(list).not.toHaveTextContent(/follow-up question/i);

      await userEvent.click(rows[0]);

      expect(router.state.location.pathname).toBe(reportPath(backend.details[0].id));
      expect(await screen.findByRole('heading', { name: 'See a doctor promptly' })).toBeVisible();
      const shared = screen.getByRole('list', { name: 'Confirmed symptoms' });
      expect(
        within(shared)
          .getAllByRole('listitem')
          .map((li) => li.textContent),
      ).toEqual(['Headache', 'Nausea']);
      expect(screen.getByText(/bright light makes it worse/)).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Migraine' })).toBeInTheDocument();
      expect(screen.getByText('Report: Not sent')).toBeInTheDocument();
      expect(screen.queryByText(/follow-up question.*answered/i)).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Find a specialist' })).toHaveAttribute(
        'href',
        PATHS.appointments,
      );
    });

    it('filters by report status and searches by condition', async () => {
      renderAppAt(PATHS.reports);
      const list = await screen.findByRole('list', { name: 'Assessments' });

      await userEvent.selectOptions(
        screen.getByRole('combobox', { name: 'Filter by report status' }),
        'REVIEWED',
      );
      expect(within(list).getAllByRole('link')).toHaveLength(1);
      expect(list).toHaveTextContent('Common Cold');

      await userEvent.selectOptions(
        screen.getByRole('combobox', { name: 'Filter by report status' }),
        'ALL',
      );
      await userEvent.type(screen.getByRole('searchbox', { name: 'Search by condition' }), 'migr');
      expect(within(list).getAllByRole('link')).toHaveLength(1);
      expect(list).toHaveTextContent('Migraine');
    });

    it('shows an empty state when there are no assessments yet', async () => {
      backend.assessments = [];
      renderAppAt(PATHS.reports);

      expect(await screen.findByRole('heading', { name: 'No assessments yet' })).toBeVisible();
      expect(
        within(screen.getByRole('main')).getByRole('link', { name: 'Start an assessment' }),
      ).toHaveAttribute('href', PATHS.assessment);
      expect(
        within(screen.getByRole('main')).queryByRole('link', { name: 'New assessment' }),
      ).not.toBeInTheDocument();
    });

    it('offers a retry when the list cannot be loaded', async () => {
      server.use(
        http.get(ASSESSMENTS_URL, () => new HttpResponse(null, { status: 503 }), { once: true }),
      );
      renderAppAt(PATHS.reports);

      expect(await screen.findByRole('alert')).toHaveTextContent(/unavailable/);
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByRole('list', { name: 'Assessments' })).toBeInTheDocument();
    });

    it('an unknown assessment id shows "not found"', async () => {
      renderAppAt(reportPath('00000000-0000-4000-8000-999999999999'));

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Assessment not found' }),
      ).toBeVisible();
    });

    it('stays readable after consent is withdrawn', async () => {
      const profile = { ...patientProfile, consentGranted: false };
      backend.profile = profile;
      renderApp({ entries: [PATHS.reports], authStatus: 'authenticated', profile });

      expect(await screen.findByRole('list', { name: 'Assessments' })).toBeInTheDocument();
    });
  });

  it('books a specialist and cancels the confirmed visit', async () => {
    const slot = {
      slotId: 'abc',
      startsAt: new Date(Date.now() + 86400000).toISOString(),
      doctorName: 'Dr Test',
      specialty: 'Cardiology',
      address: 'Test Clinic',
    };
    const visit = { ...slot, appointmentId: 'visit' };
    let booked = false;
    let cancelled = false;
    server.use(
      http.get('*/api/appointments', () =>
        HttpResponse.json({
          entries: booked
            ? [
                {
                  ...visit,
                  ...(cancelled
                    ? { cancelledBy: 'PATIENT', cancelledAt: new Date().toISOString() }
                    : {}),
                },
              ]
            : [],
        }),
      ),
      http.get('*/api/availability', () => HttpResponse.json({ entries: [slot] })),
      http.post('*/api/appointments', async ({ request }) => {
        expect(await request.json()).toEqual({ slotId: 'abc', requestId: expect.any(String) });
        booked = true;
        return HttpResponse.json(visit, { status: 201 });
      }),
      http.post('*/api/appointments/visit/cancel', () => {
        cancelled = true;
        return HttpResponse.json({
          ...visit,
          cancelledBy: 'PATIENT',
          cancelledAt: new Date().toISOString(),
        });
      }),
    );
    renderAppAt(PATHS.appointments);
    await userEvent.click(screen.getByRole('button', { name: 'Find a specialist' }));
    await userEvent.click(await screen.findByRole('button', { name: /Dr Test/ }));
    const review = screen.getByRole('region', { name: 'Confirm your visit' });
    expect(within(review).getByText('Test Clinic')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm booking' }));
    await userEvent.click(await screen.findByRole('button', { name: /^Cancel appointment/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }));
    expect(await screen.findByText(/Cancelled by patient/)).toBeVisible();
  });

  describe('doctor workspace', () => {
    it('has its own navigation and links to the review inbox', () => {
      renderAs('DOCTOR', PATHS.home);

      expect(navLinks()).toEqual(['Dashboard', 'Assessments', 'Schedule', 'Doctor profile']);
      expect(screen.getByRole('heading', { level: 1, name: 'Doctor dashboard' })).toBeVisible();
      expect(screen.getByRole('link', { name: 'Open assessment inbox' })).toHaveAttribute(
        'href',
        PATHS.doctorAssessments,
      );
    });

    it('lets the patient send the report, the doctor review it, and the patient read the notes', async () => {
      const assessment = backend.details[0];
      const report = { ...assessment.report };
      const doctorReportsUrl = '*/api/doctor/reports';
      const notes = 'Please bring your symptom diary to the appointment.';
      server.use(
        http.get(`${ASSESSMENTS_URL}/${assessment.id}`, () =>
          HttpResponse.json({ ...assessment, report }),
        ),
        http.post(`${ASSESSMENTS_URL}/${assessment.id}/report/send`, () => {
          report.status = 'SENT';
          report.doctorSpecialty = 'Neurology';
          return HttpResponse.json(report);
        }),
        http.get(doctorReportsUrl, () =>
          HttpResponse.json([{ ...report, topDisease: 'Migraine' }]),
        ),
        http.get(`${doctorReportsUrl}/${report.id}`, () => {
          report.status = 'OPENED';
          return HttpResponse.json({ ...report, confirmedSymptoms: assessment.confirmedSymptoms });
        }),
        http.post(`${doctorReportsUrl}/${report.id}/review`, async ({ request }) => {
          expect(await request.json()).toEqual({ clinicalNotes: notes });
          report.status = 'REVIEWED';
          report.clinicalNotes = notes;
          report.reviewedAt = '2026-11-21T09:00:00Z';
          return HttpResponse.json(report);
        }),
      );

      const patient = renderAppAt(reportPath(assessment.id));
      expect(await screen.findByText('Report: Not sent')).toBeVisible();
      await userEvent.click(screen.getByRole('button', { name: 'Send to specialist' }));
      expect(await screen.findByText('Report: Sent')).toBeVisible();
      patient.unmount();

      const doctor = renderAs('DOCTOR', PATHS.doctorAssessments);
      await userEvent.click(await screen.findByRole('link', { name: /Migraine/ }));
      const input = await screen.findByRole('textbox', { name: 'Clinical notes for the patient' });
      expect(screen.getByText('Confirmed: Headache, Nausea')).toBeVisible();
      await userEvent.type(input, notes);
      await userEvent.click(screen.getByRole('button', { name: 'Save review' }));
      expect(await screen.findByText(/Review saved/)).toBeVisible();
      doctor.unmount();

      renderAppAt(reportPath(assessment.id));
      expect(await screen.findByText('Report: Reviewed')).toBeVisible();
      expect(screen.getByText(notes)).toBeVisible();
      expect(screen.getByText('Neurology')).toBeVisible();
    });

    it('shows the real name and email on the doctor profile', () => {
      renderAs('DOCTOR', PATHS.doctorProfile);

      const card = screen.getByRole('region', { name: 'Your profile' });
      expect(within(card).getByRole('heading', { name: 'Sam Lee' })).toBeVisible();
      expect(within(card).getByText(patientProfile.email)).toBeVisible();
    });

    it('cannot open patient pages', () => {
      renderAs('DOCTOR', PATHS.reports);

      expect(
        screen.getByRole('heading', { name: 'This page is not part of your workspace' }),
      ).toBeVisible();
    });
  });

  describe('administrator workspace', () => {
    it('has its own navigation and honest empty states', () => {
      renderAs('ADMIN', PATHS.adminModel);

      expect(navLinks()).toEqual([
        'Overview',
        'Invitations',
        'Doctors',
        'Users',
        'AI model',
        'Access audit',
      ]);
      expect(
        screen.getByRole('heading', { name: 'Model details are not available yet' }),
      ).toBeVisible();
    });

    it('is closed to patients', () => {
      renderAppAt(PATHS.adminUsers);

      expect(
        screen.getByRole('heading', { name: 'This page is not part of your workspace' }),
      ).toBeVisible();
    });
  });
});
