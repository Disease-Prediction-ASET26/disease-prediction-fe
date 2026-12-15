import { createContext, useContext } from 'react';
import type { AdminApiClient } from './AdminApiClient';

/** DI seam for the `AdminApiClient` port; provided by `AppProviders` (MDD Iteration 12c). */
export const AdminApiContext = createContext<AdminApiClient | null>(null);

export function useAdminApiClient(): AdminApiClient {
  const client = useContext(AdminApiContext);
  if (!client) throw new Error('useAdminApiClient must be used inside <AppProviders>');
  return client;
}
