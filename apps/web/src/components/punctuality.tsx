import type { PunctualityStats } from "@loanshark/shared";
import { Badge } from "@/components/ui/badge";
import { t } from "@/strings";

const copy = t.punctuality;

/** "ตรงเวลา" in green, or "ช้า N วัน" in error red, for a paid instalment. */
export function LatenessBadge({ daysLate }: { daysLate: number }) {
  return daysLate === 0 ? (
    <Badge variant="success">{copy.onTime}</Badge>
  ) : (
    <Badge variant="destructive">{copy.late(daysLate)}</Badge>
  );
}

/** A loan's payment record: instalments paid on time vs late, and what is overdue now. */
export function PunctualitySummary({ stats }: { stats: PunctualityStats }) {
  const settled = stats.onTimeCount + stats.lateCount;
  if (settled === 0 && stats.overdueCount === 0) {
    return <p className="text-sm text-muted-foreground">{copy.nothingYet}</p>;
  }
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
      {settled > 0 && (
        <>
          <dt className="text-muted-foreground">{copy.onTimeCount}</dt>
          <dd className="flex flex-wrap items-center gap-2">
            {copy.count(stats.onTimeCount)}
            <Badge variant={stats.lateCount === 0 ? "success" : "outline"}>
              {copy.onTimeRate(Math.round((stats.onTimeCount / settled) * 100))}
            </Badge>
          </dd>
          <dt className="text-muted-foreground">{copy.lateCount}</dt>
          <dd>
            {copy.count(stats.lateCount)}
            {stats.lateCount > 0 && (
              <span className="text-muted-foreground">
                {" "}
                ({copy.lateDetail(stats.averageDaysLate.toLocaleString("en-US"), stats.maxDaysLate)})
              </span>
            )}
          </dd>
        </>
      )}
      {stats.overdueCount > 0 && (
        <>
          <dt className="text-destructive">{copy.overdueCount}</dt>
          <dd className="text-destructive">
            {copy.count(stats.overdueCount)} ({copy.overdueDetail(stats.maxOverdueDays)})
          </dd>
        </>
      )}
    </dl>
  );
}
