import { formatPhone } from "@loanshark/shared";
import { Plus, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { t } from "@/strings";
import { type Borrower, BorrowerStatus } from "./borrower-status";

const copy = t.borrowers;

type ListState = { status: "loading" } | { status: "error" } | { status: "ready"; borrowers: Borrower[] };

export function BorrowerListPage() {
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const [input, setInput] = useState(query);
  const [state, setState] = useState<ListState>({ status: "loading" });

  // Back/forward to another search: show that search in the box (unless it is what is already typed).
  useEffect(() => setInput((typed) => (typed.trim() === query ? typed : query)), [query]);

  // Debounce typing into the URL, so the search survives reloads and back navigation.
  useEffect(() => {
    const id = setTimeout(() => {
      if (input.trim() !== query) setParams(input.trim() ? { q: input.trim() } : {}, { replace: true });
    }, 250);
    return () => clearTimeout(id);
  }, [input, query, setParams]);

  useEffect(() => {
    let current = true;
    api.admin.borrowers
      .get({ query: query ? { q: query } : {} })
      .then(({ data }) => current && setState(data ? { status: "ready", borrowers: data } : { status: "error" }))
      .catch(() => current && setState({ status: "error" }));
    return () => {
      current = false;
    };
  }, [query]);

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">{copy.title}</h1>
        <Button asChild>
          <Link to="/admin/borrowers/new">
            <Plus aria-hidden />
            {copy.add}
          </Link>
        </Button>
      </div>

      <div className="relative max-w-sm">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={copy.search}
          aria-label={copy.search}
          className="pl-10"
        />
      </div>

      <Card className="p-0">
        {state.status === "loading" && <p className="p-6 text-sm text-muted-foreground">{t.common.loading}</p>}
        {state.status === "error" && (
          <p role="alert" className="p-6 text-sm text-destructive">
            {copy.loadFailed}
          </p>
        )}
        {state.status === "ready" && state.borrowers.length === 0 && (
          <p className="p-6 text-sm text-muted-foreground">{query ? copy.noMatch : copy.empty}</p>
        )}
        {state.status === "ready" && state.borrowers.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{copy.colName}</TableHead>
                <TableHead>{copy.colPhone}</TableHead>
                <TableHead>{copy.colStatus}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {state.borrowers.map((b) => (
                <TableRow key={b.id}>
                  <TableCell>
                    <Link to={`/admin/borrowers/${b.id}`} className="font-medium hover:underline">
                      {b.name}
                    </Link>
                  </TableCell>
                  <TableCell className="font-mono tabular-nums">{formatPhone(b.phone)}</TableCell>
                  <TableCell>
                    <div className="flex gap-1.5">
                      <BorrowerStatus borrower={b} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </section>
  );
}
