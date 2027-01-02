import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import { patientProfile, storedAssessmentDetail, storedAssessments } from './mocks/fixtures';
import {
  backend,
  receivedFollowUpRequests,
  receivedProfileRequests,
  receivedRequests,
} from './mocks/handlers';
import { resetAdminBackend } from './mocks/adminHandlers';
import { server } from './mocks/server';

// Node 22+ exposes a native globalThis.localStorage that is undefined unless
// Node is started with --localstorage-file, and it shadows the localStorage
// jsdom provides. Install a simple in-memory implementation so tests have a
// working localStorage regardless of the Node version.
class MemoryStorage implements Storage {
  private store = new Map<string, string>();

  get length(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }

  getItem(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) as string) : null;
  }

  key(index: number): string | null {
    return [...this.store.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
}

const memoryStorage = new MemoryStorage();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: memoryStorage,
});

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));

beforeEach(() => memoryStorage.clear());

afterEach(() => {
  cleanup();
  server.resetHandlers();
  receivedRequests.length = 0;
  receivedFollowUpRequests.length = 0;
  receivedProfileRequests.length = 0;
  backend.profile = { ...patientProfile };
  backend.assessments = [...storedAssessments];
  backend.details = [storedAssessmentDetail];
  resetAdminBackend();
  window.sessionStorage.clear();
});

afterAll(() => server.close());
