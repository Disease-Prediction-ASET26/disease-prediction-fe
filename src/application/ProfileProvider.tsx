import type { ReactNode } from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useProfileApiClient } from '../api/ProfileApiContext';
import { ApiProblemError } from '../api/errors';
import { useAuth } from '../auth/AuthContext';
import type { AcceptInvitationRequest, CreateProfileRequest, Profile } from '../domain/profile';
import type { ProfileState, ProfileStatus } from './ProfileContext';
import { ProfileContext } from './ProfileContext';

export interface ProfileProviderProps {
  /** Tests start with a loaded profile; the app loads it after login. */
  initialProfile?: Profile | null;
  children: ReactNode;
}

/**
 * The signed-in user's app profile (MDD Iteration 6). Loaded from `GET /api/me` whenever a session
 * starts; a 404 means first login, so the guards send the user to onboarding.
 */
export function ProfileProvider({ initialProfile, children }: ProfileProviderProps) {
  const { status: authStatus, sessionVersion } = useAuth();
  const client = useProfileApiClient();
  const [status, setStatus] = useState<ProfileStatus>(initialProfile ? 'ready' : 'none');
  const [profile, setProfile] = useState<Profile | null>(initialProfile ?? null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [profileSession, setProfileSession] = useState(sessionVersion);
  // Only the latest load may update state (a logout can overtake a slow request).
  const latestLoad = useRef(0);
  const skipFirstLoad = useRef(Boolean(initialProfile));
  const currentSession = useRef(sessionVersion);
  useLayoutEffect(() => {
    currentSession.current = sessionVersion;
  }, [sessionVersion]);

  const load = useCallback(() => {
    const loadId = ++latestLoad.current;
    setStatus('loading');
    setErrorMessage(null);
    setErrorCode(null);
    client
      .getProfile()
      .then((loaded) => {
        if (loadId !== latestLoad.current || currentSession.current !== sessionVersion) return;
        setProfile(loaded);
        setStatus(loaded ? 'ready' : 'needs-onboarding');
      })
      .catch((error: unknown) => {
        if (loadId !== latestLoad.current || currentSession.current !== sessionVersion) return;
        setProfile(null);
        setErrorCode(error instanceof ApiProblemError ? error.code : null);
        setErrorMessage(
          error instanceof Error ? error.message : 'Your profile could not be loaded.',
        );
        setStatus('error');
      });
  }, [client, sessionVersion]);

  useEffect(() => {
    setProfileSession(sessionVersion);
    if (authStatus === 'authenticated') {
      if (skipFirstLoad.current) {
        skipFirstLoad.current = false;
        return;
      }
      load();
    } else if (authStatus === 'anonymous') {
      latestLoad.current += 1;
      skipFirstLoad.current = false;
      setProfile(null);
      setErrorMessage(null);
      setErrorCode(null);
      setStatus('none');
    }
  }, [authStatus, load, sessionVersion]);

  const createProfile = useCallback(
    async (request: CreateProfileRequest) => {
      let created: Profile;
      try {
        created = await client.createProfile(request);
      } catch (error) {
        if (
          currentSession.current === sessionVersion &&
          error instanceof ApiProblemError &&
          error.code === 'email-not-verified'
        ) {
          setErrorCode(error.code);
          setErrorMessage(error.message);
          setStatus('error');
        }
        throw error;
      }
      if (currentSession.current !== sessionVersion) return created;
      latestLoad.current += 1;
      setProfile(created);
      setStatus('ready');
      return created;
    },
    [client, sessionVersion],
  );

  const recordConsent = useCallback(
    async (granted: boolean) => {
      const updated = await client.recordConsent(granted);
      if (currentSession.current === sessionVersion) setProfile(updated);
      return updated;
    },
    [client, sessionVersion],
  );

  const acceptInvitation = useCallback(
    async (request: AcceptInvitationRequest) => {
      const created = await client.acceptInvitation(request);
      if (currentSession.current !== sessionVersion) return created;
      latestLoad.current += 1;
      setProfile(created);
      setStatus('ready');
      return created;
    },
    [client, sessionVersion],
  );

  const value = useMemo<ProfileState>(
    () => ({
      status: profileSession === sessionVersion ? status : 'loading',
      profile: profileSession === sessionVersion ? profile : null,
      errorMessage,
      errorCode,
      reload: load,
      createProfile,
      recordConsent,
      acceptInvitation,
    }),
    [
      status,
      profile,
      profileSession,
      sessionVersion,
      errorMessage,
      errorCode,
      load,
      createProfile,
      recordConsent,
      acceptInvitation,
    ],
  );

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}
