import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AuthClient } from './AuthClient';
import type { AuthState, AuthStatus } from './AuthContext';
import { AuthContext } from './AuthContext';

export interface AuthProviderProps {
  client: AuthClient;
  /** Tests start in a known state; the app starts in `loading` and asks Hanko. */
  initialStatus?: AuthStatus;
  children: ReactNode;
}

/**
 * Session state for the whole app (MDD Iteration 6). Asks the identity provider once on start,
 * then follows its events: login, expiry, logout and account deletion.
 */
export function AuthProvider({ client, initialStatus = 'loading', children }: AuthProviderProps) {
  const [status, setStatus] = useState<AuthStatus>(initialStatus);
  const [logoutError, setLogoutError] = useState(false);
  const [logoutPending, setLogoutPending] = useState(false);
  const [sessionVersion, setSessionVersion] = useState(0);
  const sessionRevision = useRef(0);

  const transitionSession = useCallback((next: AuthStatus) => {
    sessionRevision.current += 1;
    setSessionVersion((version) => version + 1);
    setStatus(next);
  }, []);

  useEffect(() => {
    let active = true;
    const revisionAtStart = sessionRevision.current;
    client
      .hasSession()
      .then((valid) => {
        if (active && sessionRevision.current === revisionAtStart) {
          setStatus(valid ? 'authenticated' : 'anonymous');
        }
      })
      .catch(() => {
        if (active && sessionRevision.current === revisionAtStart) setStatus('anonymous');
      });
    const stopCreated = client.onSessionCreated(() => transitionSession('authenticated'));
    const stopEnded = client.onSessionEnded(() => transitionSession('anonymous'));
    return () => {
      active = false;
      stopCreated();
      stopEnded();
    };
  }, [client, transitionSession]);

  const logout = useCallback(async () => {
    setLogoutError(false);
    setLogoutPending(true);
    const revisionAtStart = ++sessionRevision.current;
    try {
      await client.logout();
      if (sessionRevision.current === revisionAtStart) transitionSession('anonymous');
      return true;
    } catch {
      // The SDK may have cleared its local token, but revocation was not confirmed.
      setLogoutError(true);
      return false;
    } finally {
      setLogoutPending(false);
    }
  }, [client, transitionSession]);

  const handleUnauthorized = useCallback(() => {
    transitionSession('anonymous');
    void client.logout().catch(() => undefined);
  }, [client, transitionSession]);

  const value = useMemo<AuthState>(
    () => ({
      status,
      sessionVersion,
      client,
      logout,
      logoutError,
      logoutPending,
      handleUnauthorized,
    }),
    [status, sessionVersion, client, logout, logoutError, logoutPending, handleUnauthorized],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
