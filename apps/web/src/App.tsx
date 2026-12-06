import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { RequireRole, RoleHomeRedirect } from "@/auth/require-role";
import { SessionProvider } from "@/auth/session";
import { Toaster } from "@/components/ui/sonner";
import { AdminHomePage } from "@/pages/admin-home-page";
import { LoginPage } from "@/pages/login-page";
import { PlaceholderPage } from "@/pages/placeholder-page";
import { UiKitPage } from "@/pages/ui-kit-page";
import { AdminShell, adminNav } from "@/shells/admin-shell";
import { BorrowerShell, borrowerNav } from "@/shells/borrower-shell";

export function App() {
  return (
    <SessionProvider>
      <BrowserRouter>
        <Routes>
          <Route index element={<RoleHomeRedirect />} />
          <Route path="login" element={<LoginPage />} />
          <Route
            path="admin"
            element={
              <RequireRole role="admin">
                <AdminShell />
              </RequireRole>
            }
          >
            <Route index element={<AdminHomePage />} />
            {adminNav
              .filter(({ to }) => to !== "/admin")
              .map(({ to, label }) => (
                <Route key={to} path={to} element={<PlaceholderPage title={label} />} />
              ))}
            {import.meta.env.DEV && <Route path="ui" element={<UiKitPage />} />}
          </Route>
          <Route
            path="me"
            element={
              <RequireRole role="borrower">
                <BorrowerShell />
              </RequireRole>
            }
          >
            {borrowerNav.map(({ to, label }) => (
              <Route key={to} path={to} element={<PlaceholderPage title={label} />} />
            ))}
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <Toaster position="top-center" />
      </BrowserRouter>
    </SessionProvider>
  );
}
