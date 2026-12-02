import { createRootRoute, createRoute, createRouter, Navigate } from '@tanstack/react-router'
import { useEffect } from 'react'
import { Layout } from './Layout'
import { ConfigPage } from './routes/config/Config'
import { Dashboard } from './routes/dashboard/Dashboard'
import { LibraryPage } from './routes/library/Library'
import { AgentsPage } from './routes/agents/Agents'
import { InsightsPage } from './routes/insights/Insights'
import { KnowPage } from './routes/know/Know'
import { useScope } from './scope'
import { SessionsPage } from './routes/sessions/Sessions'
import { SettingsPage } from './routes/settings/Settings'

const rootRoute = createRootRoute({ component: Layout })

const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: Dashboard })

const configIndexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/config', component: ConfigPage })

const configRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/repos/$repoId/config',
  component: function ConfigRedirect() {
    // Old links: pick that repo as the scope, then show the one Config page.
    const { repoId } = configRoute.useParams()
    const [, setScope] = useScope()
    useEffect(() => setScope(repoId), [repoId, setScope])
    return <Navigate to="/config" replace />
  },
})

const sessionsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/sessions', component: () => <SessionsPage /> })

const sessionRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sessions/$sessionId',
  component: function SessionRoute() {
    const { sessionId } = sessionRoute.useParams()
    return <SessionsPage sessionId={sessionId} />
  },
})

const agentsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/agents', validateSearch: (q: Record<string, unknown>): { session?: string } => (typeof q.session === 'string' ? { session: q.session } : {}), component: AgentsPage })

const insightsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/insights', component: InsightsPage })

const libraryRoute = createRoute({ getParentRoute: () => rootRoute, path: '/library', component: LibraryPage })

const knowRoute = createRoute({ getParentRoute: () => rootRoute, path: '/know', component: KnowPage })

const settingsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/settings', component: SettingsPage })

const routeTree = rootRoute.addChildren([indexRoute, sessionsRoute, sessionRoute, agentsRoute, insightsRoute, libraryRoute, configIndexRoute, configRoute, knowRoute, settingsRoute])

export const router = createRouter({ routeTree })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
