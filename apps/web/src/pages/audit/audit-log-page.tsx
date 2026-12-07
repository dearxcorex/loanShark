import { AUDIT_ACTIONS, AUDIT_ENTITIES, type AuditAction, type AuditEntity, isIsoDate } from "@loanshark/shared";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "@/api";
import { DatePicker } from "@/components/date-picker";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { dateToIsoDate, formatThaiDateTime, isoDateToDate } from "@/lib/dates";
import { t } from "@/strings";

const copy = t.audit;
/** Every action has a label; a missing one is a compile error. */
const actionLabel: Record<AuditAction, string> = copy.action;
const entityLabel: Record<AuditEntity, string> = copy.entity;

/** Radix Select has no empty value, so "no filter" is this sentinel. */
const ALL = "all";
const FILTER_KEYS = ["actorId", "action", "entity", "from", "to", "page"] as const;

type AuditPage = NonNullable<Awaited<ReturnType<typeof api.admin.audit.get>>["data"]>;
type AuditEntry = AuditPage["entries"][number];
type PageState = { status: "loading" } | { status: "error" } | { status: "ready"; page: AuditPage };

const oneOf = <T extends string>(values: readonly T[], value: string | null): T | undefined =>
  (values as readonly (string | null)[]).includes(value) ? (value as T) : undefined;
const positiveInt = (value: string | null) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};
const isoDateOrUndefined = (value: string | null) => (value && isIsoDate(value) ? value : undefined);

/** Read-only audit log: filters live in the URL, filtering and paging happen on the server. */
export function AuditLogPage() {
  const [params, setParams] = useSearchParams();
  const actorId = positiveInt(params.get("actorId"));
  const action = oneOf(AUDIT_ACTIONS, params.get("action"));
  const entity = oneOf(AUDIT_ENTITIES, params.get("entity"));
  const from = isoDateOrUndefined(params.get("from"));
  const to = isoDateOrUndefined(params.get("to"));
  const page = positiveInt(params.get("page")) ?? 1;
  const [state, setState] = useState<PageState>({ status: "loading" });
  // Kept across reloads so the actor filter does not empty out while a page loads.
  const [actors, setActors] = useState<AuditPage["actors"]>([]);

  useEffect(() => {
    let current = true;
    setState({ status: "loading" });
    api.admin.audit
      .get({
        query: {
          ...(actorId && { actorId }),
          ...(action && { action }),
          ...(entity && { entity }),
          ...(from && { from }),
          ...(to && { to }),
          ...(page > 1 && { page }),
        },
      })
      .then(({ data }) => {
        if (!current) return;
        setState(data ? { status: "ready", page: data } : { status: "error" });
        if (data) setActors(data.actors);
      })
      .catch(() => current && setState({ status: "error" }));
    return () => {
      current = false;
    };
  }, [actorId, action, entity, from, to, page]);

  /** Changing a filter goes back to the first page. */
  const update = (key: (typeof FILTER_KEYS)[number], value: string | undefined) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (key !== "page") next.delete("page");
        if (value === undefined || value === ALL) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: key !== "page" },
    );

  const filtered = [actorId, action, entity, from, to].some((v) => v !== undefined);

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl">{copy.title}</h1>
        <p className="text-sm text-muted-foreground">{copy.subtitle}</p>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <Field className="w-48">
          <FieldLabel htmlFor="audit-actor">{copy.filterActor}</FieldLabel>
          <Select value={actorId ? String(actorId) : ALL} onValueChange={(v) => update("actorId", v)}>
            <SelectTrigger id="audit-actor" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{copy.allActors}</SelectItem>
              {actors.map((a) => (
                <SelectItem key={a.id} value={String(a.id)}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field className="w-56">
          <FieldLabel htmlFor="audit-action">{copy.filterAction}</FieldLabel>
          <Select value={action ?? ALL} onValueChange={(v) => update("action", v)}>
            <SelectTrigger id="audit-action" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{copy.allActions}</SelectItem>
              {AUDIT_ACTIONS.map((a) => (
                <SelectItem key={a} value={a}>
                  {actionLabel[a]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field className="w-44">
          <FieldLabel htmlFor="audit-entity">{copy.filterEntity}</FieldLabel>
          <Select value={entity ?? ALL} onValueChange={(v) => update("entity", v)}>
            <SelectTrigger id="audit-entity" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{copy.allEntities}</SelectItem>
              {AUDIT_ENTITIES.map((e) => (
                <SelectItem key={e} value={e}>
                  {entityLabel[e]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field className="w-44">
          <FieldLabel htmlFor="audit-from">{copy.from}</FieldLabel>
          <DatePicker
            id="audit-from"
            value={from ? isoDateToDate(from) : undefined}
            onChange={(d) => update("from", d && dateToIsoDate(d))}
          />
        </Field>
        <Field className="w-44">
          <FieldLabel htmlFor="audit-to">{copy.to}</FieldLabel>
          <DatePicker id="audit-to" value={to ? isoDateToDate(to) : undefined} onChange={(d) => update("to", d && dateToIsoDate(d))} />
        </Field>
        {filtered && (
          <Button variant="ghost" onClick={() => setParams({}, { replace: true })}>
            {copy.clearFilters}
          </Button>
        )}
      </div>

      <Card className="p-0">
        {state.status === "loading" && <p className="p-6 text-sm text-muted-foreground">{t.common.loading}</p>}
        {state.status === "error" && (
          <p role="alert" className="p-6 text-sm text-destructive">
            {copy.loadFailed}
          </p>
        )}
        {state.status === "ready" && state.page.entries.length === 0 && (
          <p className="p-6 text-sm text-muted-foreground">{filtered || state.page.total > 0 ? copy.noMatch : copy.empty}</p>
        )}
        {state.status === "ready" && state.page.entries.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{copy.colAt}</TableHead>
                <TableHead>{copy.colActor}</TableHead>
                <TableHead>{copy.colAction}</TableHead>
                <TableHead>{copy.colSubject}</TableHead>
                <TableHead>{copy.colData}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {state.page.entries.map((entry) => (
                <TableRow key={entry.id} className="align-top">
                  <TableCell className="whitespace-nowrap tabular-nums">{formatThaiDateTime(new Date(entry.at))}</TableCell>
                  <TableCell>{entry.actor?.name ?? copy.systemActor}</TableCell>
                  <TableCell>{actionLabel[entry.action]}</TableCell>
                  <TableCell>
                    <SubjectLinks entry={entry} />
                  </TableCell>
                  <TableCell>
                    <EntryData data={entry.data} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {state.status === "ready" && state.page.total > 0 && (
        <Pager page={state.page} onPage={(p) => update("page", p === 1 ? undefined : String(p))} />
      )}
    </section>
  );
}

/** Links to what the entry is about: the borrower, and for loan entries the loan (payments are shown on their loan). */
function SubjectLinks({ entry }: { entry: AuditEntry }) {
  if (entry.entity === "settings") return <span>{copy.entity.settings}</span>;
  if (entry.entityId === null) return <span className="text-muted-foreground">{copy.noData}</span>;
  const linkClass = "hover:underline";
  const borrower = entry.subject && (
    <Link to={`/admin/borrowers/${entry.subject.id}`} className={linkClass}>
      {copy.borrower(entry.subject.name)}
    </Link>
  );

  if (entry.entity === "user") {
    return (
      borrower ?? (
        <Link to={`/admin/borrowers/${entry.entityId}`} className={linkClass}>
          {copy.borrowerNo(entry.entityId)}
        </Link>
      )
    );
  }

  const paymentId = typeof entry.data?.paymentId === "number" ? entry.data.paymentId : null;
  return (
    <div className="flex flex-col gap-0.5">
      <Link to={`/admin/loans/${entry.entityId}`} className={`font-mono tabular-nums ${linkClass}`}>
        {paymentId === null ? copy.loan(entry.entityId) : copy.loanPayment(entry.entityId, paymentId)}
      </Link>
      {borrower && <span className="text-xs text-muted-foreground">{borrower}</span>}
    </div>
  );
}

/** The action-specific data, collapsed until asked for. */
function EntryData({ data }: { data: Record<string, unknown> | null }) {
  if (!data || Object.keys(data).length === 0) return <span className="text-muted-foreground">{copy.noData}</span>;
  return (
    <details className="max-w-md">
      <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">{copy.showData}</summary>
      <pre className="mt-2 overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap break-all">
        {JSON.stringify(data, null, 2)}
      </pre>
    </details>
  );
}

function Pager({ page, onPage }: { page: AuditPage; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(page.total / page.pageSize));
  return (
    <nav className="flex items-center justify-between gap-3">
      <span className="text-sm text-muted-foreground tabular-nums">{copy.pageOf(page.page, pages, page.total)}</span>
      <div className="flex gap-2">
        <Button variant="outline" disabled={page.page <= 1} onClick={() => onPage(Math.min(page.page - 1, pages))}>
          <ChevronLeft aria-hidden />
          {copy.prev}
        </Button>
        <Button variant="outline" disabled={page.page >= pages} onClick={() => onPage(page.page + 1)}>
          {copy.next}
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </nav>
  );
}
