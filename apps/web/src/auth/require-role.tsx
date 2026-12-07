import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { t } from "@/strings";
import { CHANGE_PASSWORD_PATH, homeFor, landingFor, type Role, useSession } from "./session";

/**
 * Page guard. Signed out → /login (and back here afterwards); on a temporary password → the change-password
 * screen; signed in with another role → that role's home.
 * This only keeps people out of the wrong screens; the API enforces the same rules on every request.
 */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { session } = useSession();
  const location = useLocation();

  if (session.status === "loading") return <LoadingScreen />;
  if (session.status === "signedOut") {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (session.user.mustChangePw) {
    return <Navigate to={CHANGE_PASSWORD_PATH} replace state={{ from: location.pathname + location.search }} />;
  }
  if (session.user.role !== role) return <Navigate to={homeFor(session.user.role)} replace />;
  return children;
}

/** Sends `/` to the right home: login when signed out, otherwise the user's role home. */
export function RoleHomeRedirect() {
  const { session } = useSession();
  if (session.status === "loading") return <LoadingScreen />;
  return <Navigate to={session.status === "signedIn" ? landingFor(session.user) : "/login"} replace />;
}

export function LoadingScreen() {
  return (
    <p role="status" className="grid min-h-dvh place-items-center text-sm text-muted-foreground">
      {t.common.loading}
    </p>
  );
}
