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
  closed: "neutral",
} as const satisfies Record<Status, string>;

/** `label` overrides the standard wording where a screen needs its own (the colour still follows `status`). */
export function StatusBadge({ status, label, className }: { status: Status; label?: string; className?: string }) {
  return (
    <Badge variant={variantFor[status]} data-status={status} className={className}>
      {label ?? t.status[status]}
    </Badge>
  );
}
