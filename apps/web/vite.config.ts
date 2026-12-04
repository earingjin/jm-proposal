import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// VITE_API_MODE=real 일 때 /api 요청은 로컬 백엔드(127.0.0.1:8787)로 보낸다
export default defineConfig({ plugins: [react()], server: { host: '127.0.0.1', port: 5173, proxy: { '/api': { target: process.env.VITE_PROXY_TARGET ?? 'http://127.0.0.1:8787', changeOrigin: false } } } });
