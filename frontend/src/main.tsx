import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ApiError, api } from "./api";
import { AppShell } from "./components/app-shell";
import { TooltipProvider } from "./components/ui/tooltip";
import RecoveryPage from "./pages/recovery";
import LiveInvestigation, { SessionControls } from "./pages/live-investigation";
import "./styles/index.css";

const NetworkPage = lazy(() => import("./pages/network"));
const DiscoveryPage = lazy(() => import("./pages/discovery"));
const DecisionsPage = lazy(() => import("./pages/decisions"));
const ReputationPage = lazy(() => import("./pages/reputation"));
const AttacksPage = lazy(() => import("./pages/attacks"));
const ReportsPage = lazy(() => import("./pages/reports"));
const ControlsPage = lazy(() => import("./pages/controls"));
const NotFoundPage = lazy(() => import("./pages/not-found"));

const client = new QueryClient({
  queryCache: new QueryCache({ onError: (error, query) => console.error("[TraceCrew]", query.queryKey, error) }),
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      // A wrong shape or a refusal won't fix itself, so only retry dropped connections.
      retry: (count, error) => count < 2 && error instanceof ApiError && (error.kind === "network" || error.kind === "timeout"),
      retryDelay: (n) => 600 * 2 ** n,
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <TooltipProvider delayDuration={300}>
        <BrowserRouter>
          <Routes>
            <Route element={<AppShell />}>
              <Route index element={<Navigate to="/recovery" replace />} />
              <Route path="recovery/:runId?" element={api.mode === "api" ? <LiveInvestigation /> : <RecoveryPage />} />
              <Route path="network" element={<NetworkPage />} />
              <Route path="discovery" element={api.mode === "api" ? <LiveInvestigation discovery /> : <DiscoveryPage />} />
              <Route path="decisions" element={<DecisionsPage />} />
              <Route path="reputation/:agentId?" element={<ReputationPage />} />
              <Route path="attacks" element={<AttacksPage />} />
              <Route path="reports/:reportId?" element={<ReportsPage />} />
              <Route path="controls" element={api.mode === "api" ? <SessionControls /> : <ControlsPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
);
