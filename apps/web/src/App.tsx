import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { RequireRole, RoleHomeRedirect } from "@/auth/require-role";
import { SessionProvider } from "@/auth/session";
import { Toaster } from "@/components/ui/sonner";
import { AdminHomePage } from "@/pages/admin-home-page";
import { AuditLogPage } from "@/pages/audit/audit-log-page";
import { BorrowerDetailPage } from "@/pages/borrowers/borrower-detail-page";
import { BorrowerListPage } from "@/pages/borrowers/borrower-list-page";
import { BorrowerNewPage } from "@/pages/borrowers/borrower-new-page";
import { ChangePasswordPage } from "@/pages/change-password-page";
import { LoanDetailPage } from "@/pages/loans/loan-detail-page";
import { LoanListPage } from "@/pages/loans/loan-list-page";
import { LoanNewPage } from "@/pages/loans/loan-new-page";
import { LoginPage } from "@/pages/login-page";
import { BorrowerHomePage } from "@/pages/me/borrower-home-page";
import { MyLoanPage } from "@/pages/me/my-loan-page";
import { MyPaymentsPage } from "@/pages/me/my-payments-page";
import { UploadSlipPage } from "@/pages/me/upload-slip-page";
import { PlaceholderPage } from "@/pages/placeholder-page";
import { SettingsPage } from "@/pages/settings/settings-page";
import { SlipReviewPage } from "@/pages/slip-review/slip-review-page";
import { UiKitPage } from "@/pages/ui-kit-page";
import { AdminShell, adminNav } from "@/shells/admin-shell";
import { BorrowerShell } from "@/shells/borrower-shell";

export function App() {
  return (
    <SessionProvider>
      <BrowserRouter>
        <Routes>
          <Route index element={<RoleHomeRedirect />} />
          <Route path="login" element={<LoginPage />} />
          <Route path="change-password" element={<ChangePasswordPage />} />
          <Route
            path="admin"
            element={
              <RequireRole role="admin">
                <AdminShell />
              </RequireRole>
            }
          >
            <Route index element={<AdminHomePage />} />
            <Route path="borrowers" element={<BorrowerListPage />} />
            <Route path="borrowers/new" element={<BorrowerNewPage />} />
            <Route path="borrowers/:id" element={<BorrowerDetailPage />} />
            <Route path="loans" element={<LoanListPage />} />
            <Route path="loans/new" element={<LoanNewPage />} />
            <Route path="loans/:id" element={<LoanDetailPage />} />
            <Route path="slips" element={<SlipReviewPage />} />
            <Route path="audit" element={<AuditLogPage />} />
            <Route path="settings" element={<SettingsPage />} />
            {adminNav
              .filter(({ to }) => !["/admin", "/admin/borrowers", "/admin/loans", "/admin/slips", "/admin/audit", "/admin/settings"].includes(to))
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
            <Route index element={<BorrowerHomePage />} />
            <Route path="loans/:id" element={<MyLoanPage />} />
            <Route path="upload" element={<UploadSlipPage />} />
            <Route path="history" element={<MyPaymentsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <Toaster position="top-center" />
      </BrowserRouter>
    </SessionProvider>
  );
}
