import { api } from "@/api";
import { Badge } from "@/components/ui/badge";
import { t } from "@/strings";

export type Borrower = NonNullable<Awaited<ReturnType<typeof api.admin.borrowers.get>>["data"]>[number];

/**
 * Account state badges: active/inactive, plus "waiting for password" while an active borrower is still on a
 * temporary one. Inactive is neutral grey, not error red: it is a deliberate admin choice, not a problem.
 */
export function BorrowerStatus({ borrower }: { borrower: Pick<Borrower, "active" | "mustChangePw"> }) {
  if (!borrower.active) return <Badge variant="neutral">{t.borrowers.inactive}</Badge>;
  return (
    <>
      <Badge variant="success">{t.borrowers.active}</Badge>
      {borrower.mustChangePw && <Badge variant="partial">{t.borrowers.mustChangePw}</Badge>}
    </>
  );
}
