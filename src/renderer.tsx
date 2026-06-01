/**
 * Renderer entry. Loaded by Vite (see index.html). Runs in the sandboxed,
 * context-isolated renderer process — no Node access; OS calls go through
 * window.dashboardAPI (see preload.ts). Here we just mount React.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import UnifiedDashboard from './App';

const container = document.getElementById('root');
if (!container) throw new Error('Root element #root not found');

createRoot(container).render(
  <React.StrictMode>
    <UnifiedDashboard />
  </React.StrictMode>,
);
