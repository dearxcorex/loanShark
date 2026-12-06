import { useSignedInUser } from "@/auth/session";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { t } from "@/strings";

/** Protected admin landing page. The dashboard itself arrives in a later ticket. */
export function AdminHomePage() {
  const user = useSignedInUser();

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl">{t.adminHome.greeting(user.name)}</h1>
        <p className="text-muted-foreground">{t.admin.nav.dashboard}</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t.common.comingSoon}</CardTitle>
          <CardDescription>{t.common.comingSoonDetail}</CardDescription>
        </CardHeader>
      </Card>
    </section>
  );
}
