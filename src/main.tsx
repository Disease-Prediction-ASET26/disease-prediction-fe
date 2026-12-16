import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { clientErrorTelemetry } from './observability/clientErrorTelemetry';
import '@radix-ui/themes/tokens.css';
import '@radix-ui/themes/components.css';
import './styles.css';

const container = document.getElementById('root');
if (!container) throw new Error('Root element #root not found');

clientErrorTelemetry.installBrowserListeners();
const root = createRoot(container, clientErrorTelemetry.rootOptions);

root.render(
  <StrictMode>
    <App />
  </StrictMode>,
);
