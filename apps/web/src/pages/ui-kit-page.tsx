import { useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/date-picker";
import { Money } from "@/components/money";
import { type Status, StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatThaiDate } from "@/lib/dates";
import { t } from "@/strings";

const k = t.kit;

const sampleInstallments: { installment: number; due: Date; satang: number; status: Status }[] = [
  { installment: 1, due: new Date("2026-10-05T00:00:00+07:00"), satang: 250000, status: "paid" },
  { installment: 2, due: new Date("2026-11-05T00:00:00+07:00"), satang: 250000, status: "partial" },
  { installment: 3, due: new Date("2026-12-05T00:00:00+07:00"), satang: 250000, status: "overdue" },
  { installment: 4, due: new Date("2027-01-05T00:00:00+07:00"), satang: 250000, status: "pending" },
];

/** Dev-only gallery: every base component rendered with Furrow tokens and Thai copy. */
export function UiKitPage() {
  const [due, setDue] = useState<Date | undefined>();

  return (
    <section className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl">{k.title}</h1>
        <p className="text-lg text-muted-foreground">
          {k.thaiSample} <Money satang={1234550} className="text-foreground" />
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{k.buttons}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Button>{k.primary}</Button>
          <Button variant="secondary">{k.secondary}</Button>
          <Button variant="outline">{k.outline}</Button>
          <Button variant="destructive">{k.destructive}</Button>
          <Button size="sm">{k.primary}</Button>
          {(Object.keys(t.status) as Status[]).map((s) => (
            <StatusBadge key={s} status={s} />
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{k.form}</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup className="max-w-md">
            <Field>
              <FieldLabel htmlFor="kit-name">{k.borrowerName}</FieldLabel>
              <Input id="kit-name" placeholder={k.borrowerNamePlaceholder} />
            </Field>
            <Field>
              <FieldLabel htmlFor="kit-amount">{k.amount}</FieldLabel>
              <Input id="kit-amount" inputMode="decimal" className="font-mono tabular-nums" />
            </Field>
            <Field>
              <FieldLabel htmlFor="kit-due">{k.dueDate}</FieldLabel>
              <DatePicker id="kit-due" value={due} onChange={setDue} />
            </Field>
            <Field>
              <FieldLabel htmlFor="kit-frequency">{k.frequency}</FieldLabel>
              <Select>
                <SelectTrigger id="kit-frequency" className="w-full">
                  <SelectValue placeholder={k.frequencyPlaceholder} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="weekly">{k.weekly}</SelectItem>
                  <SelectItem value="monthly">{k.monthly}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{k.table}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{k.colInstallment}</TableHead>
                <TableHead>{k.colDue}</TableHead>
                <TableHead className="text-right">{k.colAmount}</TableHead>
                <TableHead>{k.colStatus}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sampleInstallments.map((r) => (
                <TableRow key={r.installment}>
                  <TableCell className="tabular-nums">{r.installment}</TableCell>
                  <TableCell>{formatThaiDate(r.due)}</TableCell>
                  <TableCell className="text-right">
                    <Money satang={r.satang} />
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={r.status} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-3">
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="outline">{k.dialog}</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{k.dialogTitle}</DialogTitle>
              <DialogDescription>{k.dialogBody}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">{k.secondary}</Button>
              </DialogClose>
              <DialogClose asChild>
                <Button>{k.confirm}</Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Button variant="outline" onClick={() => toast.success(k.toastMessage)}>
          {k.toast}
        </Button>
      </div>
    </section>
  );
}
