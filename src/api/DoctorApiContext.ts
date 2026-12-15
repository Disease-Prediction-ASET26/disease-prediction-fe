import { createContext, useContext } from 'react';
import type { DoctorApiClient } from './HttpDoctorApiClient';

export const DoctorApiContext = createContext<DoctorApiClient | null>(null);

export function useDoctorApiClient(): DoctorApiClient {
  const client = useContext(DoctorApiContext);
  if (!client) throw new Error('useDoctorApiClient must be used inside <AppProviders>');
  return client;
}
