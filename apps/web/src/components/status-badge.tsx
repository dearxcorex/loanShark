import { Badge } from "@/components/ui/badge";
import { t } from "@/strings";

export type Status = keyof typeof t.status;

/**
 * Colour meaning is fixed: paid/approved are green, overdue/rejected are error red.
 * The tangerine accent is never used for a status (it is reserved for buttons and highlights).
 */
const variantFor = {
  unpaid: "neutral",
  paid: "success",
  approved: "success",
  partial: "partial",
  pending: "neutral",
  overdue: "destructive",
  rejected: "destructive",
} as const satisfies Record<Status, string>;

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  return (
    <Badge variant={variantFor[status]} data-status={status} className={className}>
      {t.status[status]}
    </Badge>
  );
}
