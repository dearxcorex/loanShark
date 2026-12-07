import {
  formatSatang,
  isDueDateLocked,
  isLockedInstallment,
  openOwedSatang,
  parseBaht,
  planScheduleEdit,
  type ScheduleEditPlan,
  satangToBahtInput,
} from "@loanshark/shared";
import { CalendarCog } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/api";
import { DatePicker } from "@/components/date-picker";
import { FormAlert } from "@/components/form-alert";
import { Money } from "@/components/money";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiErrorCode, apiErrorMessage } from "@/lib/api-errors";
import { dateToIsoDate, formatThaiDay, isoDateToDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { t } from "@/strings";
import type { AdminLoan } from "./loan-parts";

const copy = t.lifecycle;

type Draft = { id: number; dueDate: string; amount: string };

const draftOf = (loan: AdminLoan): Draft[] =>
  loan.installments.map((i) => ({ id: i.id, dueDate: i.dueDate, amount: satangToBahtInput(i.amountSatang) }));

/**
 * Edits due dates and amounts of instalments not yet fully paid, and corrects the due date of paid ones. "Review" checks the edits with the same
 * `planScheduleEdit` the API runs and shows what changes, including any change to the schedule total, before saving.
 */
export function EditScheduleDialog({ loan, onDone }: { loan: AdminLoan; onDone: (loan: AdminLoan) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft[]>(() => draftOf(loan));
  const [plan, setPlan] = useState<ScheduleEditPlan | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onOpenChange = (next: boolean) => {
    if (next) {
      setDraft(draftOf(loan));
      setPlan(null);
      setFailure(null);
    }
    setOpen(next);
  };

  const edits = () =>
    draft.map((d) => ({ id: d.id, dueDate: d.dueDate, amountSatang: parseBaht(d.amount) ?? Number.NaN }));

  const review = () => {
    setFailure(null);
    const result = planScheduleEdit(loan.installments, edits());
    if ("error" in result) return setFailure(apiErrorMessage(result.error));
    if (result.changes.length === 0) return setFailure(copy.noChanges);
    setPlan(result);
  };

  const save = async () => {
    setSaving(true);
    setFailure(null);
    const { data, error } = await api.admin
      .loans({ id: loan.id })
      .installments.patch({ installments: edits() })
      .catch(() => ({ data: null, error: null }));
    setSaving(false);
    if (!data) {
      setFailure(apiErrorMessage(apiErrorCode(error)));
      setPlan(null);
      return;
    }
    onDone(data);
    setOpen(false);
    toast.success(data.status === "settled" ? copy.editedSettled : copy.edited);
  };

  const update = (id: number, change: Partial<Draft>) =>
    setDraft((rows) => rows.map((r) => (r.id === id ? { ...r, ...change } : r)));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Button size="sm" variant="outline" onClick={() => onOpenChange(true)}>
        <CalendarCog aria-hidden />
        {copy.editSchedule}
      </Button>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{plan ? copy.confirmTitle : copy.editTitle}</DialogTitle>
          <DialogDescription>{plan ? copy.confirmBody(plan.changes.length) : copy.editBody}</DialogDescription>
        </DialogHeader>
        <FormAlert message={failure} />

        {plan ? (
          <ConfirmChanges plan={plan} remainingAfterSatang={remainingAfter(loan, plan)} />
        ) : (
          <div className="max-h-[55vh] overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">{t.loans.colSeq}</TableHead>
                  <TableHead>{t.loans.colDue}</TableHead>
                  <TableHead className="w-40 text-right">{t.loans.colAmount}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loan.installments.map((row) => {
                  const d = draft.find((x) => x.id === row.id)!;
                  const locked = isLockedInstallment(row);
                  const dateLocked = isDueDateLocked(row);
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="font-mono tabular-nums">{row.seq}</TableCell>
                      <TableCell>
                        {dateLocked ? (
                          <span className="flex items-center gap-2">
                            {formatThaiDay(row.dueDate)}
                            <StatusBadge status={row.status} />
                          </span>
                        ) : (
                          <span className="flex items-center gap-2">
                            <DatePicker
                              id={`due-${row.id}`}
                              value={d.dueDate ? isoDateToDate(d.dueDate) : undefined}
                              onChange={(date) => update(row.id, { dueDate: date ? dateToIsoDate(date) : "" })}
                            />
                            {locked && <StatusBadge status={row.status} />}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {locked ? (
                          <Money satang={row.amountSatang} />
                        ) : (
                          <div className="flex flex-col items-end gap-1">
                            <Input
                              aria-label={`${t.loans.colAmount} ${copy.rowChange(row.seq)}`}
                              value={d.amount}
                              onChange={(e) => update(row.id, { amount: e.target.value })}
                              inputMode="decimal"
                              autoComplete="off"
                              className="text-right font-mono tabular-nums"
                            />
                            {row.paidSatang > 0 && (
                              <span className="text-xs text-muted-foreground">
                                {copy.paidSoFar(formatSatang(row.paidSatang))}
                              </span>
                            )}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        <DialogFooter>
          {plan ? (
            <>
              <Button type="button" variant="outline" onClick={() => setPlan(null)} disabled={saving}>
                {copy.back}
              </Button>
              <Button type="button" onClick={save} disabled={saving}>
                {saving ? copy.saving : copy.editConfirm}
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {copy.cancel}
              </Button>
              <Button type="button" onClick={review}>
                {copy.review}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** What will still be owed once the plan is saved. */
function remainingAfter(loan: AdminLoan, plan: ScheduleEditPlan) {
  return openOwedSatang(
    loan.installments.map((i) => {
      const change = plan.changes.find((c) => c.id === i.id);
      return change ? { ...i, ...change.after } : i;
    }),
  );
}

function ConfirmChanges({ plan, remainingAfterSatang }: { plan: ScheduleEditPlan; remainingAfterSatang: number }) {
  const diff = plan.totalAfterSatang - plan.totalBeforeSatang;
  return (
    <div className="flex flex-col gap-4 text-sm">
      <ul className="flex flex-col gap-2">
        {plan.changes.map((c) => (
          <li key={c.id} className="grid grid-cols-[4rem_1fr] gap-x-3 rounded-card bg-muted/60 p-3">
            <span className="font-medium">{copy.rowChange(c.seq)}</span>
            <span className="flex flex-col gap-1">
              {c.before.dueDate !== c.after.dueDate && (
                <span>
                  <span className="text-muted-foreground line-through">{formatThaiDay(c.before.dueDate)}</span> →{" "}
                  {formatThaiDay(c.after.dueDate)}
                </span>
              )}
              {c.before.amountSatang !== c.after.amountSatang && (
                <span>
                  <Money satang={c.before.amountSatang} className="text-muted-foreground line-through" /> →{" "}
                  <Money satang={c.after.amountSatang} />
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {diff === 0 ? (
        <p className="text-muted-foreground">{copy.totalUnchanged}</p>
      ) : (
        <dl aria-live="polite" className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 rounded-card border border-border p-3">
          <dt className="text-muted-foreground">{copy.totalBefore}</dt>
          <dd className="text-right">
            <Money satang={plan.totalBeforeSatang} />
          </dd>
          <dt className="text-muted-foreground">{copy.totalAfter}</dt>
          <dd className="text-right">
            <Money satang={plan.totalAfterSatang} />
          </dd>
          <dt className="font-medium">{copy.totalDiff}</dt>
          <dd className={cn("text-right font-semibold", diff < 0 ? "text-success" : "text-destructive")}>
            {diff > 0 ? "+" : "−"}
            <Money satang={Math.abs(diff)} />
          </dd>
        </dl>
      )}
      {remainingAfterSatang === 0 && <p className="text-success">{copy.settlesAfterEdit}</p>}
    </div>
  );
}
