import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/red-hat-display';
import '@fontsource-variable/red-hat-mono';
import { applyTokens } from './ui/theme/tokens';
import { App } from './App';
import './styles.css';

applyTokens();

const root = document.getElementById('root');
if (!root) throw new Error('#root missing');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
