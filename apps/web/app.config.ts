import { defineConfig } from '@tanstack/start/config';
import tsConfigPaths from 'vite-tsconfig-paths';
import viteReact from '@vitejs/plugin-react';

export default defineConfig({
  tsr: {
    appDirectory: 'src',
    autoCodeSplitting: true,
  },
  // Exclude __root.tsx from React Refresh to prevent duplicate injection
  // caused by @tanstack/start-config adding viteReact to both client and SSR routers
  react: {
    exclude: ['**/__root.tsx'],
  },
  routers: {
    ssr: {},
    client: {},
  },
  vite: {
    plugins: [
      tsConfigPaths({
        projects: ['./tsconfig.json'],
      }),
    ],
    define: {
      'process.env.TSS_SERVER_FN_BASE': JSON.stringify('/_server'),
    },
  },
});