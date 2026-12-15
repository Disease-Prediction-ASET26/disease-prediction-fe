import { setupServer } from 'msw/node';
import { adminHandlers } from './adminHandlers';
import { handlers } from './handlers';

export const server = setupServer(...handlers, ...adminHandlers);
