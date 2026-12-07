import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { api } from "@/api";

const CHANGED = "loanshark:pending-slips-changed";

/** Tell the navigation badge the pending-slip count may have changed (after an approve or reject). */
export const notifyPendingSlipsChanged = () => window.dispatchEvent(new Event(CHANGED));

/**
 * How many slips wait for review, for the admin navigation badge. Refreshed on every page change and whenever
 * the review page reports a change. Null until the first answer, or if it cannot be loaded.
 */
export function usePendingSlipCount(): number | null {
  const { pathname } = useLocation();
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let current = true;
    const load = () =>
      api.admin.payments.pending.count
        .get()
        .then(({ data }) => current && data && setCount(data.count))
        .catch(() => {});
    load();
    window.addEventListener(CHANGED, load);
    return () => {
      current = false;
      window.removeEventListener(CHANGED, load);
    };
  }, [pathname]);

  return count;
}
