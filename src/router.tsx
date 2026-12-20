import {
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
} from "@tanstack/react-router";
import { isEnabled } from "@/lib/features";
import { RootLayout } from "@/routes/root";
import { AppLayout } from "@/routes/app-layout";
import { StartGate } from "@/routes/start";
import { TxDetailPage } from "@/routes/tx";
import { OnboardingPage } from "@/routes/onboarding";
import { DashboardPage } from "@/routes/dashboard";
import { PoolsPage } from "@/routes/pools";
import { ActivityPage } from "@/routes/activity";
import { AddressesPage } from "@/routes/addresses";
import { AddressPaymentsPage } from "@/routes/address-payments";
import { NotesPage } from "@/routes/notes";
import { SignaturesPage } from "@/routes/signatures";
import { UnlockPage } from "@/routes/unlock";

const rootRoute = createRootRoute({
  component: RootLayout,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: StartGate,
});

const onboardingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/onboarding",
  validateSearch: (s: Record<string, unknown>): { mode?: "add" } => ({
    mode: s.mode === "add" ? "add" : undefined,
  }),
  component: OnboardingPage,
});

const appLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "app",
  component: AppLayout,
});

const txRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/tx/$txid",
  component: TxDetailPage,
});

const dashboardRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/dashboard",
  component: DashboardPage,
});

const poolsRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/pools",
  component: PoolsPage,
});

const activityRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/activity",
  component: ActivityPage,
});

const notesRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/notes",
  beforeLoad: () => {
    if (!isEnabled("notes")) throw redirect({ to: "/dashboard" });
  },
  validateSearch: (s: Record<string, unknown>): { view?: "timeline" } => ({
    view: s.view === "timeline" ? "timeline" : undefined,
  }),
  component: NotesPage,
});

const addressesRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/addresses",
  validateSearch: (
    s: Record<string, unknown>,
  ): { kind?: "transparent"; address?: string } => ({
    kind: s.kind === "transparent" ? "transparent" : undefined,
    address: typeof s.address === "string" ? s.address : undefined,
  }),
  component: AddressesPage,
});

const addressPaymentsRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/addresses/$addressId/payments",
  component: AddressPaymentsPage,
});

const signaturesRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/addresses/signatures",
  validateSearch: (s: Record<string, unknown>): { sign?: string } => ({
    sign: typeof s.sign === "string" ? s.sign : undefined,
  }),
  component: SignaturesPage,
});

const unlockRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/unlock",
  component: UnlockPage,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  onboardingRoute,
  unlockRoute,
  appLayoutRoute.addChildren([
    dashboardRoute,
    poolsRoute,
    activityRoute,
    addressesRoute,
    addressPaymentsRoute,
    signaturesRoute,
    notesRoute,
    txRoute,
  ]),
]);

export const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  defaultViewTransition: false,
  scrollRestoration: true,
  scrollToTopSelectors: ['[data-scroll-restoration-id="app-main"]'],
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
