# Development

Read the [Code0 development experience](code0-experience.md) for five specific review and debugging tasks, the follow-up fixes and an example of a suggestion that was declined.

The apps/api workspace owns Express, the MongoDB lifecycle and HTTP tests. The apps/web workspace owns the React shell, routing, query state and status API client. Vite forwards /api to 127.0.0.1:4000 by default. Set API_PROXY_TARGET for a different development backend or VITE_API_BASE for a public API base path. Keep database credentials outside the web workspace.

Run npm.cmd run dev for concurrent reload, or use dev:web and dev:api independently. Run npm.cmd run format to apply Prettier and npm.cmd run lint to check TypeScript source. Build output goes to the workspace dist directories. Run npm.cmd start -w @opsplus/api from the root to start the compiled API. Host the web build through a server that routes /api to Express and supports SPA fallback.

Use strict TypeScript, native ESM and colocated module boundaries. The web theme uses CSS variables and Tailwind 4. Vite and React provide the tooling needed to add shadcn/ui and Recharts when a feature needs them. Add tested vertical slices to the routing, service and persistence boundaries as requirements arrive.

## Resolved dependency versions

| Workspace | Direct packages resolved in the lockfile                                                                                                                                                                                                                                                  |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Root      | ESLint 10.17.0, @eslint/js 10.0.1, TypeScript 5.9.3, typescript-eslint 8.76.0, @types/node 24.19.5, Prettier 3.10.3, Vitest 4.1.12, concurrently 9.2.5                                                                                                                                    |
| API       | Express 5.3.0, Mongoose 9.13.6, Zod 4.6.7, Helmet 8.3.1, CORS 2.8.6, Pino 10.4.0, Supertest 7.3.2, @types/express 5.0.6, @types/cors 2.8.19, @types/supertest 6.0.3                                                                                                                       |
| Web       | React and React DOM 19.3.1, Vite 8.4.4, @vitejs/plugin-react 6.3.1, Tailwind CSS and @tailwindcss/vite 4.3.5, React Router 7.18.8, Lucide React 0.468.0, TanStack Query 5.108.8, React Testing Library 16.3.3, jest-dom 6.9.1, jsdom 27.4.0, @types/react 19.3.4, @types/react-dom 19.3.0 |
