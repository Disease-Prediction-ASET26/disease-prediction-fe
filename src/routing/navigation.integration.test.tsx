import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { receivedRequests, validationErrorHandler } from '../test/mocks/handlers';
import { server } from '../test/mocks/server';
import { renderAppAt } from '../test/renderRouter';
import { PATHS } from './paths';

/** Full route table + real page/hook/HTTP client, with `POST /api/assessments` mocked by MSW. */
describe('navigation flow (integration)', () => {
  const textbox = () => screen.getByRole('textbox', { name: 'Your symptoms' });
  const submit = () => userEvent.click(screen.getByRole('button', { name: 'Get assessment' }));

  it('opens mobile navigation, contains keyboard focus, and returns focus on Escape', async () => {
    const user = userEvent.setup();
    let deferredFocus: FrameRequestCallback | undefined;
    const requestAnimationFrame = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        deferredFocus = callback;
        return 1;
      });
    renderAppAt(PATHS.home);
    const menu = screen.getByRole('button', { name: 'Open navigation' });

    try {
      await user.click(menu);

      expect(menu).toHaveAttribute('aria-expanded', 'true');
      expect(
        within(screen.getByRole('complementary')).getByRole('link', { name: 'Pocket Doc home' }),
      ).toHaveFocus();
      await user.keyboard('{Shift>}{Tab}{/Shift}');
      expect(screen.getByRole('button', { name: 'Sign out' })).toHaveFocus();

      expect(deferredFocus).toBeDefined();
      act(() => deferredFocus?.(0));
      expect(screen.getByRole('button', { name: 'Sign out' })).toHaveFocus();

      await user.keyboard('{Escape}');
      expect(menu).toHaveAttribute('aria-expanded', 'false');
      expect(menu).toHaveFocus();

      await user.click(menu);
      await user.click(
        within(screen.getByRole('complementary')).getByRole('link', { name: 'Pocket Doc home' }),
      );
      expect(menu).toHaveAttribute('aria-expanded', 'false');
    } finally {
      requestAnimationFrame.mockRestore();
    }
  });

  it('returns to the overview from the sidebar and the mobile brand', async () => {
    const user = userEvent.setup();
    const { router } = renderAppAt(PATHS.assessment);

    await user.click(
      within(screen.getByRole('complementary')).getByRole('link', { name: 'Pocket Doc home' }),
    );
    expect(router.state.location.pathname).toBe(PATHS.home);
    expect(await screen.findByRole('heading', { name: 'Your overview' })).toBeVisible();

    await user.click(screen.getByRole('link', { name: /Start a new assessment/ }));
    await user.click(
      within(screen.getByRole('banner')).getByRole('link', { name: 'Pocket Doc home' }),
    );
    expect(router.state.location.pathname).toBe(PATHS.home);
    expect(await screen.findByRole('heading', { name: 'Your overview' })).toBeVisible();
  });

  it('home → assessment via the call to action', async () => {
    const { router } = renderAppAt(PATHS.home);

    await userEvent.click(screen.getByRole('link', { name: /Start a new assessment/ }));

    expect(router.state.location.pathname).toBe(PATHS.assessment);
    expect(textbox()).toBeInTheDocument();
  });

  it('updates the browser title when navigating between views', async () => {
    renderAppAt(PATHS.home);
    expect(document.title).toBe('Overview | Pocket Doc');

    await userEvent.click(screen.getByRole('link', { name: /Start a new assessment/ }));
    expect(document.title).toBe('New assessment | Pocket Doc');
  });

  it('offers a keyboard shortcut past repeated navigation', () => {
    renderAppAt(PATHS.home);
    const skip = screen.getByRole('link', { name: 'Skip to content' });
    const target = document.querySelector(skip.getAttribute('href')!);
    expect(target).toHaveAttribute('tabindex', '-1');
    expect(target).toContainElement(screen.getByRole('main'));
  });

  it('a valid submit navigates to /assessment/result and renders the predictions', async () => {
    const { router } = renderAppAt(PATHS.assessment);

    await userEvent.type(textbox(), 'I have a cough');
    await submit();

    expect(
      await screen.findByRole('heading', { name: 'Most likely condition' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATHS.result);
    expect(screen.getByText('Common Cold')).toBeInTheDocument();
    expect(screen.getByText('82%')).toBeInTheDocument();
    expect(receivedRequests).toHaveLength(1);
  });

  it('moves focus to the new view heading after navigating', async () => {
    renderAppAt(PATHS.assessment);

    await userEvent.type(textbox(), 'I have a cough');
    await submit();

    const heading = await screen.findByRole('heading', { level: 1, name: 'Your assessment' });
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it('an emergency response navigates to /assessment/emergency and shows the 112 banner', async () => {
    const { router } = renderAppAt(PATHS.assessment);

    await userEvent.type(textbox(), 'sudden chest pain');
    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent('112');
    expect(router.state.location.pathname).toBe(PATHS.emergency);
    // The page leads with the ambulance instruction and the red flag behind it.
    expect(
      screen.getByRole('heading', { name: 'Call an ambulance (112) now' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/heart emergency/);
    // FR-P5: prediction is halted, with no link through to it.
    expect(screen.queryByText('Common Cold')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /assessment details/i })).not.toBeInTheDocument();
  });

  it('an URGENT response shows the result with a "see a doctor promptly" banner above it', async () => {
    const { router } = renderAppAt(PATHS.assessment);

    await userEvent.type(textbox(), 'I have a high fever');
    await submit();

    expect(
      await screen.findByRole('heading', { name: 'See a doctor promptly' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATHS.result);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('Common Cold')).toBeInTheDocument();
    // The banner comes before the result.
    const banner = screen.getByRole('status', { name: '' });
    const result = screen.getByRole('heading', { name: 'Most likely condition' });
    expect(banner.compareDocumentPosition(result) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('note')).toHaveTextContent('This is not a medical diagnosis');
  });

  it('a benign response shows no urgency banner', async () => {
    renderAppAt(PATHS.assessment);

    await userEvent.type(textbox(), 'I have a cough');
    await submit();

    expect(
      await screen.findByRole('heading', { name: 'Most likely condition' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'See a doctor promptly' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a 400 keeps the user on /assessment with a validation message', async () => {
    server.use(validationErrorHandler);
    const { router } = renderAppAt(PATHS.assessment);

    await userEvent.type(textbox(), 'cough');
    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent(/describe at least one symptom/i);
    expect(router.state.location.pathname).toBe(PATHS.assessment);
  });

  it('browser back from the result returns to the form', async () => {
    const { router } = renderAppAt(PATHS.home, PATHS.assessment);

    await userEvent.type(textbox(), 'cough');
    await submit();
    await screen.findByRole('heading', { name: 'Most likely condition' });

    await act(() => router.navigate(-1));

    expect(router.state.location.pathname).toBe(PATHS.assessment);
    expect(textbox()).toBeInTheDocument();

    await act(() => router.navigate(1));
    expect(router.state.location.pathname).toBe(PATHS.result);
    expect(screen.getByText('Common Cold')).toBeInTheDocument();
  });

  it('the main navigation starts a new assessment from the result view', async () => {
    const { router } = renderAppAt(PATHS.assessment);
    await userEvent.type(textbox(), 'cough');
    await submit();
    await screen.findByRole('heading', { name: 'Most likely condition' });

    await userEvent.click(screen.getByRole('link', { name: 'New assessment' }));

    expect(router.state.location.pathname).toBe(PATHS.assessment);
    expect(textbox()).toHaveValue('');
  });
});
