import { useSignedInUser } from "@/auth/session";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { t } from "@/strings";

/** Borrower landing page. Loans and due alerts arrive in a later ticket. */
export function BorrowerHomePage() {
  const user = useSignedInUser();

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-2xl">{t.borrowerHome.greeting(user.name)}</h1>
      <Card>
        <CardHeader>
          <CardTitle>{t.common.comingSoon}</CardTitle>
          <CardDescription>{t.common.comingSoonDetail}</CardDescription>
        </CardHeader>
      </Card>
    </section>
  );
}
