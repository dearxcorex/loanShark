import { FileText, LayoutDashboard, ReceiptText, ScrollText, Settings, Users } from "lucide-react";
import { NavLink, Outlet } from "react-router";
import { useSignedInUser } from "@/auth/session";
import { ApiStatus } from "@/components/api-status";
import { LogoutButton } from "@/components/logout-button";
import { cn } from "@/lib/utils";
import { t } from "@/strings";

export const adminNav = [
  { to: "/admin", label: t.admin.nav.dashboard, icon: LayoutDashboard, end: true },
  { to: "/admin/borrowers", label: t.admin.nav.borrowers, icon: Users, end: false },
  { to: "/admin/loans", label: t.admin.nav.loans, icon: FileText, end: false },
  { to: "/admin/slips", label: t.admin.nav.slips, icon: ReceiptText, end: false },
  { to: "/admin/audit", label: t.admin.nav.audit, icon: ScrollText, end: false },
  { to: "/admin/settings", label: t.admin.nav.settings, icon: Settings, end: false },
] as const;

const navItem = ({ isActive }: { isActive: boolean }) =>
  cn(
    "relative flex h-11 shrink-0 items-center gap-3 rounded-pill px-3 text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
    isActive &&
      "bg-sidebar-accent font-medium text-sidebar-accent-foreground before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-sidebar-primary",
  );

/** Desktop-first admin layout: sidebar on wide screens, scrollable top nav on narrow ones. */
export function AdminShell() {
  const user = useSignedInUser();

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <aside className="border-b border-sidebar-border bg-sidebar md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:border-r md:border-b-0">
        <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-2 md:items-baseline md:pt-5 md:pb-6">
          <span className="font-display text-lg font-semibold tracking-display">{t.app.name}</span>
          <LogoutButton className="-mr-2.5 md:hidden" />
          <span className="hidden text-xs text-muted-foreground md:inline">{t.admin.shellLabel}</span>
        </div>
        <nav aria-label={t.admin.navLabel} className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:overflow-visible">
          {adminNav.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={navItem}>
              <Icon aria-hidden className="size-4" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="hidden flex-col gap-3 border-t border-sidebar-border px-5 py-4 md:flex">
          <span className="truncate text-sm font-medium">{user.name}</span>
          <LogoutButton className="-ml-2.5 self-start" />
          <ApiStatus />
        </div>
      </aside>
      <main className="mx-auto w-full max-w-6xl px-5 py-8 md:px-10 md:py-10">
        <Outlet />
      </main>
    </div>
  );
}
