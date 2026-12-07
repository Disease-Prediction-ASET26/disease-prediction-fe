import { useCallback } from 'react';
import { useProfileApiClient } from '../api/ProfileApiContext';
import type { InvitationPreview } from '../domain/profile';
import { useLoad } from './useLoad';

/** MDD Iteration 12c: role and email of the invitation this tab opened, if any. */
export function useInvitationPreview(token: string | null) {
  const client = useProfileApiClient();
  const load = useCallback(
    () => (token ? client.lookupInvitation(token) : Promise.resolve(null)),
    [client, token],
  );
  return useLoad<InvitationPreview | null>(load, `invitation:${token ?? 'none'}`);
}
