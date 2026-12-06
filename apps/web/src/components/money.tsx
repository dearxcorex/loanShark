import { formatSatang } from "@loanshark/shared";
import { cn } from "@/lib/utils";

/** An amount of money. Tabular numerals so columns of amounts line up; Red Hat Mono for emphasis. */
export function Money({ satang, className }: { satang: number; className?: string }) {
  return <span className={cn("font-mono tabular-nums", className)}>{formatSatang(satang)}</span>;
}
