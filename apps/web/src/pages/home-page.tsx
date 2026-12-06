import { Link } from "react-router";
import { ApiStatus } from "@/components/api-status";
import { Button } from "@/components/ui/button";
import { t } from "@/strings";

/** Temporary entry point until login (ticket 03) decides where each role lands. */
export function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-5">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl">{t.app.name}</h1>
        <p className="text-muted-foreground">{t.app.tagline}</p>
      </div>
      <div className="flex flex-col gap-3">
        <p className="text-sm font-medium">{t.home.title}</p>
        <Button asChild>
          <Link to="/admin">{t.home.admin}</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/me">{t.home.borrower}</Link>
        </Button>
      </div>
      <ApiStatus />
    </main>
  );
}
