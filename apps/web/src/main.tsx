import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import './styles/tokens.css';
import './styles/app.css';
import { config } from './config';
import App from './App';

async function boot() {
  if (config.apiMode === 'mock') { const { installMock } = await import('./mock'); installMock(); }
  const qc = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } });
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode><QueryClientProvider client={qc}><BrowserRouter><App /></BrowserRouter></QueryClientProvider></React.StrictMode>,
  );
}
void boot();
