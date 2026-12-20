import { lazy, Suspense, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  GlobalLoadingProvider,
  RouteLoadingOverlay,
  StartupBoundary,
} from './components/ui/Loading'
import '@fontsource-variable/inter'
import './styles/theme.css'
import './styles/workspace.css'
import './styles/glass.css'
import './styles/settings.css'

const App = lazy(() => import('./App').then(({ App }) => ({ default: App })))
const root = document.getElementById('root')
if (!root) throw new Error('Application root is missing')

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={new QueryClient()}>
      <BrowserRouter>
        <StartupBoundary>
          <GlobalLoadingProvider>
            <Suspense fallback={<RouteLoadingOverlay />}>
              <App />
            </Suspense>
          </GlobalLoadingProvider>
        </StartupBoundary>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
