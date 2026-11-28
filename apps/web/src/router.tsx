import {
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
} from '@tanstack/react-router';
import { HomePage } from './features/home/HomePage';

const rootRoute = createRootRoute({ component: Outlet });

const homeRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: HomePage });

const tourRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/t/$tenant/$tour',
  component: lazyRouteComponent(() => import('./features/tour/TourRoute'), 'TourRoute'),
});

const studioRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/studio',
  component: lazyRouteComponent(() => import('./features/studio/StudioApp'), 'StudioApp'),
});

const studioTourRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/studio/$tenant/$tour',
  component: lazyRouteComponent(() => import('./features/studio/StudioApp'), 'StudioTourRoute'),
});

const caseRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/case-study',
  component: lazyRouteComponent(() => import('./features/case/CaseStudyPage'), 'CaseStudyPage'),
});

const creditsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/credits',
  component: lazyRouteComponent(() => import('./features/case/CreditsPage'), 'CreditsPage'),
});

const routeTree = rootRoute.addChildren([
  homeRoute,
  tourRoute,
  studioRoute,
  studioTourRoute,
  caseRoute,
  creditsRoute,
]);

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  scrollRestoration: true,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
