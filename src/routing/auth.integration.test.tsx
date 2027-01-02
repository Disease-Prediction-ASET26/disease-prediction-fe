import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { FakeAuthClient } from '../test/FakeAuthClient';
import { patientProfile, problem } from '../test/mocks/fixtures';
import {
  backend,
  CONSENTS_URL,
  profileServerErrorHandler,
  PROFILE_URL,
  receivedProfileRequests,
  receivedRequests,
  sessionEndedHandler,
} from '../test/mocks/handlers';
import { server } from '../test/mocks/server';
import { renderApp } from '../test/renderRouter';
import { PATHS, readRedirectTarget } from './paths';

/**
 * MDD Iteration 6, Step 5: login, first-login onboarding, consent and session end, through the
 * real route table, providers and HTTP clients. Hanko is faked; the backend is MSW and answers
 * 401 to any request without the Bearer token.
 */
describe('authentication flow (integration)', () => {
  const hankoAuth = () => document.querySelector('hanko-auth');
  const textbox = () => screen.findByRole('textbox', { name: 'Your symptoms' });

  it('the home page stays public', async () => {
    renderApp({ entries: [PATHS.home], auth: new FakeAuthClient(false) });

    expect(await screen.findByRole('heading', { name: 'Check your symptoms' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('waits for the saved session and profile before showing the overview', async () => {
    let restoreSession!: (valid: boolean) => void;
    let releaseProfile!: () => void;
    let profileStarted!: () => void;
    const auth = new FakeAuthClient(true);
    vi.spyOn(auth, 'hasSession').mockReturnValue(
      new Promise((resolve) => {
        restoreSession = resolve;
      }),
    );
    const pending = new Promise<void>((resolve) => {
      releaseProfile = resolve;
    });
    const started = new Promise<void>((resolve) => {
      profileStarted = resolve;
    });
    server.use(
      http.get(PROFILE_URL, async () => {
        profileStarted();
        await pending;
        return HttpResponse.json(patientProfile);
      }),
    );

    renderApp({ entries: [PATHS.home], auth });
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    expect(screen.queryByRole('heading', { name: 'Check your symptoms' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();

    await act(async () => restoreSession(true));
    await started;
    expect(screen.getByRole('status')).toHaveTextContent('Loading your profile');
    expect(screen.queryByRole('heading', { name: 'Check your symptoms' })).not.toBeInTheDocument();
    await act(async () => releaseProfile());
    expect(await screen.findByRole('heading', { name: 'Your overview' })).toBeVisible();
  });

  it('offers to retry a failed profile check on the home page', async () => {
    server.use(
      profileServerErrorHandler,
      http.post('*/api/telemetry/client-errors', () => new HttpResponse(null, { status: 204 })),
    );
    renderApp({ entries: [PATHS.home], auth: new FakeAuthClient(true) });
    expect(
      await screen.findByRole('heading', { name: 'Your profile could not be loaded' }),
    ).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Check your symptoms' })).not.toBeInTheDocument();
    server.use(http.get(PROFILE_URL, () => HttpResponse.json(patientProfile)));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Your overview' })).toBeVisible();
  });

  it('explains sign-in and account creation options', async () => {
    renderApp({ entries: [PATHS.login], auth: new FakeAuthClient(false) });

    await screen.findByRole('heading', { name: 'Sign in' });
    expect(
      screen.getByText(/sign in or create an account to check your symptoms/i),
    ).toBeInTheDocument();
    expect(hankoAuth()).not.toBeNull();
  });

  it('returns to the public home page from the Pocket Doc brand', async () => {
    const { router } = renderApp({ entries: [PATHS.login], auth: new FakeAuthClient(false) });
    await screen.findByRole('heading', { name: 'Sign in' });
    await userEvent.click(screen.getByRole('link', { name: 'Pocket Doc home' }));
    expect(router.state.location.pathname).toBe(PATHS.home);
    expect(await screen.findByRole('heading', { name: 'Check your symptoms' })).toBeVisible();
  });

  it('a signed-out visit to /assessment goes to /login and comes back after login', async () => {
    const auth = new FakeAuthClient(false);
    const { router } = renderApp({ entries: [PATHS.assessment], auth });

    await screen.findByRole('heading', { name: 'Sign in' });
    expect(router.state.location.pathname).toBe(PATHS.login);
    expect(hankoAuth()).not.toBeNull();

    act(() => auth.completeLogin());

    expect(await textbox()).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATHS.assessment);
  });

  it.each([
    ['PATIENT', 'Your overview'],
    ['DOCTOR', 'Doctor dashboard'],
    ['ADMIN', 'System overview'],
  ] as const)('opens the %s overview after direct sign-in', async (role, heading) => {
    backend.profile = { ...patientProfile, role };
    const auth = new FakeAuthClient(false);
    const { router } = renderApp({ entries: [PATHS.login], auth });
    await screen.findByRole('heading', { name: 'Sign in' });

    act(() => auth.completeLogin());

    expect(await screen.findByRole('heading', { name: heading })).toBeVisible();
    expect(router.state.location.pathname).toBe(PATHS.home);
  });

  it('first login: onboarding creates the profile with consent, then the assessment works', async () => {
    backend.profile = null;
    const auth = new FakeAuthClient(false);
    const { router } = renderApp({ entries: [PATHS.assessment], auth });
    await screen.findByRole('heading', { name: 'Sign in' });

    act(() => auth.completeLogin());

    await screen.findByRole('heading', { name: 'Complete your profile' });
    expect(router.state.location.pathname).toBe(PATHS.onboarding);
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'Save and continue' });
    expect(save).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Full name'), '  Ana Pop ');
    expect(save).toBeDisabled(); // consent is required
    await userEvent.click(screen.getByRole('checkbox', { name: /I consent/ }));
    await userEvent.click(save);

    expect(await textbox()).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATHS.assessment);
    expect(receivedProfileRequests.find((r) => r.method === 'POST')?.body).toEqual({
      fullName: 'Ana Pop',
      dateOfBirth: null,
      consentGranted: true,
    });

    await userEvent.type(await textbox(), 'I have a cough');
    await userEvent.click(screen.getByRole('button', { name: 'Get assessment' }));
    expect(
      await screen.findByRole('heading', { name: 'Most likely condition' }),
    ).toBeInTheDocument();
    expect(receivedRequests).toHaveLength(1);
  });

  it('explains an invalid birth date before submitting a profile', async () => {
    backend.profile = null;
    renderApp({ entries: [PATHS.onboarding] });

    await screen.findByRole('heading', { name: 'Complete your profile' });
    await userEvent.type(screen.getByLabelText('Full name'), 'Ana Pop');
    await userEvent.click(screen.getByRole('checkbox', { name: /I consent/ }));
    const date = screen.getByLabelText('Date of birth (optional)');
    await userEvent.type(date, '2999-01-01');

    expect(date).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Enter a date before today.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Save and continue' })).toBeDisabled();
    expect(receivedProfileRequests.filter((request) => request.method === 'POST')).toHaveLength(0);

    await userEvent.clear(date);
    expect(screen.getByRole('button', { name: 'Save and continue' })).toBeEnabled();
  });

  it('a signed-in user without a profile cannot skip onboarding', async () => {
    backend.profile = null;
    const { router } = renderApp({ entries: [PATHS.account] });

    await screen.findByRole('heading', { name: 'Complete your profile' });
    expect(router.state.location.pathname).toBe(PATHS.onboarding);
  });

  it('/onboarding with a finished profile goes to the assessment', async () => {
    const { router } = renderApp({ entries: [PATHS.onboarding] });

    expect(await textbox()).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATHS.assessment);
  });

  it('withdrawing consent blocks assessments until it is given again', async () => {
    const { router } = renderApp({ entries: [PATHS.account] });
    await userEvent.click(await screen.findByRole('button', { name: 'Withdraw consent' }));
    expect(await screen.findByRole('button', { name: 'Give consent' })).toBeInTheDocument();

    await act(() => router.navigate(PATHS.assessment));
    expect(screen.getByRole('heading', { name: 'Consent needed' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: /Review consent/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Give consent' }));
    await screen.findByRole('button', { name: 'Withdraw consent' });

    await act(() => router.navigate(PATHS.assessment));
    expect(await textbox()).toBeInTheDocument();
    expect(receivedProfileRequests.filter((r) => r.path === '/api/me/consents')).toHaveLength(2);
  });

  it('ignores a previous session’s late consent response after an account switch', async () => {
    let release!: () => void;
    let markStarted!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    server.use(
      http.post(CONSENTS_URL, async () => {
        markStarted();
        await pending;
        return HttpResponse.json({ ...patientProfile, consentGranted: false });
      }),
    );
    const auth = new FakeAuthClient(true);
    renderApp({ entries: [PATHS.account], auth });
    await userEvent.click(await screen.findByRole('button', { name: 'Withdraw consent' }));
    await started;

    backend.profile = { ...patientProfile, id: 'another-patient', fullName: 'Another Patient' };
    act(() => auth.completeLogin());
    await waitFor(() =>
      expect(within(screen.getByRole('main')).getByText('Another Patient')).toBeVisible(),
    );
    await act(async () => release());
    expect(within(screen.getByRole('main')).getByText('Another Patient')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Give consent' })).not.toBeInTheDocument();
  });

  it('a session that ends (expiry, logout elsewhere) sends the user to /login', async () => {
    const auth = new FakeAuthClient(true);
    const { router } = renderApp({ entries: [PATHS.assessment], auth });
    await textbox();

    act(() => auth.endSession());

    await screen.findByRole('heading', { name: 'Sign in' });
    expect(router.state.location.pathname).toBe(PATHS.login);
  });

  it('a 401 from the backend signs the user out', async () => {
    server.use(sessionEndedHandler);
    const auth = new FakeAuthClient(true);
    const { router } = renderApp({ entries: [PATHS.assessment], auth });
    await userEvent.type(await textbox(), 'cough');

    await userEvent.click(screen.getByRole('button', { name: 'Get assessment' }));

    await screen.findByRole('heading', { name: 'Sign in' });
    expect(router.state.location.pathname).toBe(PATHS.login);
    expect(auth.logoutCalls).toBe(1);
  });

  it('sign out in the header ends the session and goes home', async () => {
    const auth = new FakeAuthClient(true);
    const { router } = renderApp({ entries: [PATHS.assessment], auth });
    await textbox();

    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.home));
    expect(auth.logoutCalls).toBe(1);
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Account' })).not.toBeInTheDocument();
  });

  it.each([false, true])(
    'reports unconfirmed sign-out and allows retry (local token cleared: %s)',
    async (clearedLocally) => {
      const auth = new FakeAuthClient(true);
      auth.logoutFails = true;
      auth.logoutEndsLocallyBeforeFailure = clearedLocally;
      const { router } = renderApp({ entries: [PATHS.assessment], auth });
      await textbox();

      await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('could not confirm sign-out');
      expect(auth.logoutCalls).toBe(1);

      auth.logoutFails = false;
      await userEvent.click(screen.getByRole('button', { name: 'Try signing out again' }));
      await waitFor(() => expect(router.state.location.pathname).toBe(PATHS.home));
      expect(screen.queryByText(/could not confirm sign-out/)).not.toBeInTheDocument();
      expect(auth.logoutCalls).toBe(2);
    },
  );

  it('lets an existing user verify their email without loading the protected profile', async () => {
    server.use(
      http.get(PROFILE_URL, () =>
        HttpResponse.json(problem(403, 'email-not-verified'), { status: 403 }),
      ),
    );
    renderApp({ entries: [PATHS.account] });

    expect(await screen.findByRole('heading', { name: 'Verify your email' })).toBeInTheDocument();
    expect(document.querySelector('hanko-profile')).not.toBeNull();
    expect(screen.getByText(/sign out and sign in again/i)).toBeInTheDocument();
    expect(screen.queryByText(patientProfile.fullName)).not.toBeInTheDocument();
  });

  it('asks quarantined users to contact support instead of verifying their email', async () => {
    server.use(
      http.get(PROFILE_URL, () =>
        HttpResponse.json(problem(403, 'account-quarantined'), { status: 403 }),
      ),
    );
    renderApp({ entries: [PATHS.account] });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your account needs review. Please contact support.',
    );
    expect(screen.queryByRole('heading', { name: 'Verify your email' })).not.toBeInTheDocument();
    expect(document.querySelector('hanko-profile')).toBeNull();
  });

  it('offers email verification when onboarding is rejected', async () => {
    backend.profile = null;
    server.use(
      http.post(PROFILE_URL, () =>
        HttpResponse.json(problem(400, 'email-not-verified'), { status: 400 }),
      ),
    );
    renderApp({ entries: [PATHS.onboarding] });
    await screen.findByRole('heading', { name: 'Complete your profile' });
    await userEvent.type(screen.getByLabelText('Full name'), 'Ana Pop');
    await userEvent.click(screen.getByRole('checkbox', { name: /I consent/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

    expect(await screen.findByRole('heading', { name: 'Verify your email' })).toBeInTheDocument();
    expect(document.querySelector('hanko-profile')).not.toBeNull();
  });

  it('the account page shows the profile and Hanko profile element', async () => {
    renderApp({ entries: [PATHS.account] });

    await screen.findByRole('heading', { name: 'Your account' });
    const page = screen.getByRole('main');
    expect(within(page).getByText(patientProfile.email)).toBeInTheDocument();
    expect(within(page).getByText(patientProfile.fullName)).toBeInTheDocument();
    expect(document.querySelector('hanko-profile')).not.toBeNull();
  });

  it('a profile that cannot be loaded can be retried', async () => {
    server.use(profileServerErrorHandler);
    renderApp({ entries: [PATHS.assessment] });

    await screen.findByRole('heading', { name: 'Your profile could not be loaded' });
    server.resetHandlers();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await textbox()).toBeInTheDocument();
  });

  it('doctors are told assessments are for patients', async () => {
    backend.profile = { ...patientProfile, role: 'DOCTOR', consentGranted: false };
    renderApp({ entries: [PATHS.assessment] });

    expect(
      await screen.findByRole('heading', { name: 'Assessments are for patients' }),
    ).toBeInTheDocument();
  });

  it('shows a message when Hanko cannot be loaded', async () => {
    const auth = new FakeAuthClient(false);
    auth.elementsFail = true;
    renderApp({ entries: [PATHS.login], auth });

    expect(await screen.findByRole('alert')).toHaveTextContent('Sign-in is unavailable');
    expect(hankoAuth()).toBeNull();
  });
});

describe('readRedirectTarget', () => {
  it.each([
    [{ from: '/account' }, '/account'],
    [{ from: '/assessment?x=1' }, '/assessment?x=1'],
    [undefined, PATHS.assessment],
    [{ from: 'https://evil.example' }, PATHS.assessment],
    [{ from: '//evil.example' }, PATHS.assessment],
    [{ from: PATHS.login }, PATHS.assessment],
    [{ from: PATHS.onboarding }, PATHS.assessment],
  ])('%j → %s', (state, expected) => {
    expect(readRedirectTarget(state)).toBe(expected);
  });
});
