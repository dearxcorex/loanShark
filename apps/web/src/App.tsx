import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { Toaster } from "@/components/ui/sonner";
import { HomePage } from "@/pages/home-page";
import { PlaceholderPage } from "@/pages/placeholder-page";
import { UiKitPage } from "@/pages/ui-kit-page";
import { AdminShell, adminNav } from "@/shells/admin-shell";
import { BorrowerShell, borrowerNav } from "@/shells/borrower-shell";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route index element={<HomePage />} />
        <Route path="admin" element={<AdminShell />}>
          {adminNav.map(({ to, label }) => (
            <Route key={to} path={to} element={<PlaceholderPage title={label} />} />
          ))}
          {import.meta.env.DEV && <Route path="ui" element={<UiKitPage />} />}
        </Route>
        <Route path="me" element={<BorrowerShell />}>
          {borrowerNav.map(({ to, label }) => (
            <Route key={to} path={to} element={<PlaceholderPage title={label} />} />
          ))}
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster position="top-center" />
    </BrowserRouter>
  );
}
