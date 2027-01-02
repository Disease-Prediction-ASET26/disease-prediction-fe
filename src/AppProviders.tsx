import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Theme } from '@radix-ui/themes';
import { AppointmentClient, AppointmentContext } from './api/appointments';
import { AdminApiContext } from './api/AdminApiContext';
import { AssessmentApiContext } from './api/AssessmentApiContext';
import { createAuthorizedFetch } from './api/authorizedFetch';
import { DoctorApiContext } from './api/DoctorApiContext';
import { HttpAdminApiClient } from './api/HttpAdminApiClient';
import { HttpAssessmentApiClient, resolveApiBaseUrl } from './api/HttpAssessmentApiClient';
import { HttpDoctorApiClient } from './api/HttpDoctorApiClient';
import { HttpProfileApiClient } from './api/HttpProfileApiClient';
import { ProfileApiContext } from './api/ProfileApiContext';
import { ProfileProvider } from './application/ProfileProvider';
import { ResourceCacheProvider } from './application/ResourceCacheProvider';
import { clientErrorTelemetry } from './observability/clientErrorTelemetry';
import type { AuthClient } from './auth/AuthClient';
import { useAuth } from './auth/AuthContext';
import type { AuthStatus } from './auth/AuthContext';
import { AuthProvider } from './auth/AuthProvider';
import type { Profile } from './domain/profile';
import { ThemeContext } from './ThemeContext';
import type { Appearance } from './ThemeContext';

export interface AppProvidersProps {
  authClient: AuthClient;
  initialAuthStatus?: AuthStatus;
  initialProfile?: Profile | null;
  fetchFn?: typeof fetch;
  children: ReactNode;
}

/** Builds the API clients on top of the session: every call carries the Bearer token. */
function ApiClientsProvider({
  children,
  fetchFn,
}: {
  children: ReactNode;
  fetchFn?: typeof fetch;
}) {
  const { client, handleUnauthorized, status } = useAuth();
  const baseUrl = resolveApiBaseUrl();
  const authorizedFetch = useMemo(
    () =>
      createAuthorizedFetch(
        () => client.waitForSessionToken(),
        handleUnauthorized,
        fetchFn,
        (response) => clientErrorTelemetry.reportApiServerError(response.headers.get('X-Trace-Id')),
      ),
    [client, handleUnauthorized, fetchFn],
  );
  useEffect(() => {
    clientErrorTelemetry.setAuthorizedFetch(
      status === 'authenticated' ? authorizedFetch : null,
      baseUrl,
    );
    return () => clientErrorTelemetry.setAuthorizedFetch(null, baseUrl);
  }, [authorizedFetch, baseUrl, status]);
  const clients = useMemo(
    () => ({
      assessment: new HttpAssessmentApiClient(baseUrl, authorizedFetch),
      profile: new HttpProfileApiClient(authorizedFetch, baseUrl),
      admin: new HttpAdminApiClient(authorizedFetch, baseUrl),
      appointments: new AppointmentClient(authorizedFetch, baseUrl),
      doctor: new HttpDoctorApiClient(authorizedFetch, baseUrl),
    }),
    [authorizedFetch, baseUrl],
  );
  return (
    <AssessmentApiContext.Provider value={clients.assessment}>
      <ProfileApiContext.Provider value={clients.profile}>
        <AdminApiContext.Provider value={clients.admin}>
          <DoctorApiContext.Provider value={clients.doctor}>
            <AppointmentContext.Provider value={clients.appointments}>
              {children}
            </AppointmentContext.Provider>
          </DoctorApiContext.Provider>
        </AdminApiContext.Provider>
      </ProfileApiContext.Provider>
    </AssessmentApiContext.Provider>
  );
}

/** Session → API clients → profile. Wraps the router in the app and in tests. */
export function AppProviders({
  authClient,
  initialAuthStatus,
  initialProfile,
  fetchFn,
  children,
}: AppProvidersProps) {
  const [preference, setPreference] = useState<Appearance | null>(() => {
    try {
      const stored = window.localStorage.getItem('pocket-doc-theme');
      return stored === 'light' || stored === 'dark' ? stored : null;
    } catch {
      return null;
    }
  });
  const [systemDark, setSystemDark] = useState(
    () =>
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemDark(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  const appearance = preference ?? (systemDark ? 'dark' : 'light');
  useEffect(() => {
    document.documentElement.dataset.theme = appearance;
    return () => {
      delete document.documentElement.dataset.theme;
    };
  }, [appearance]);
  const toggle = () => {
    const next = appearance === 'light' ? 'dark' : 'light';
    setPreference(next);
    try {
      window.localStorage.setItem('pocket-doc-theme', next);
    } catch {
      /* Storage may be unavailable. */
    }
  };

  return (
    <ThemeContext.Provider value={{ appearance, toggle }}>
      <Theme appearance={appearance} accentColor="grass" grayColor="sage" radius="medium">
        <AuthProvider client={authClient} initialStatus={initialAuthStatus}>
          <ApiClientsProvider fetchFn={fetchFn}>
            <ProfileProvider initialProfile={initialProfile}>
              <ResourceCacheProvider>{children}</ResourceCacheProvider>
            </ProfileProvider>
          </ApiClientsProvider>
        </AuthProvider>
      </Theme>
    </ThemeContext.Provider>
  );
}
