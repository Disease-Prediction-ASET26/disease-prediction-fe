import type { ReactNode } from 'react';
import { useMemo } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useProfile } from './ProfileContext';
import { ResourceCache, ResourceCacheContext } from './resourceCache';

/** A new cache is created for each session and profile; it is never stored on disk. */
export function ResourceCacheProvider({ children }: { children: ReactNode }) {
  const { status, sessionVersion } = useAuth();
  const { profile } = useProfile();
  const scope =
    status === 'authenticated' && profile
      ? JSON.stringify([
          sessionVersion,
          profile.id,
          profile.role,
          profile.status,
          profile.doctorVerified,
          profile.consentGranted,
        ])
      : null;
  const cache = useMemo(() => (scope === null ? null : new ResourceCache()), [scope]);
  return <ResourceCacheContext.Provider value={cache}>{children}</ResourceCacheContext.Provider>;
}
