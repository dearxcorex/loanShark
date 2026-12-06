import { History, House, Upload } from "lucide-react";
import { NavLink, Outlet } from "react-router";
import { LogoutButton } from "@/components/logout-button";
import { cn } from "@/lib/utils";
import { t } from "@/strings";

export const borrowerNav = [
  { to: "/me", label: t.borrower.nav.home, icon: House, end: true },
  { to: "/me/upload", label: t.borrower.nav.upload, icon: Upload, end: false },
  { to: "/me/history", label: t.borrower.nav.history, icon: History, end: false },
] as const;

const tab = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-xs text-muted-foreground transition-colors",
    isActive && "font-medium text-foreground [&_svg]:text-primary",
  );

/** Mobile-first borrower layout: single column, bottom tab bar within thumb reach. */
export function BorrowerShell() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-background">
      <header className="flex items-center justify-between border-b border-border px-5 py-3">
        <span className="font-display text-lg font-semibold tracking-display">{t.app.name}</span>
        <LogoutButton className="-mr-2.5" />
      </header>
      <main className="flex-1 px-5 py-6 pb-24">
        <Outlet />
      </main>
      <nav
        aria-label={t.borrower.navLabel}
        className="fixed inset-x-0 bottom-0 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto flex max-w-md">
          {borrowerNav.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={tab}>
              <Icon aria-hidden className="size-5" />
              {label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
