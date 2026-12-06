import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { t } from "@/strings";

/** Stand-in for pages that later tickets build. */
export function PlaceholderPage({ title }: { title: string }) {
  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-2xl">{title}</h1>
      <Card>
        <CardHeader>
          <CardTitle>{t.common.comingSoon}</CardTitle>
          <CardDescription>{t.common.comingSoonDetail}</CardDescription>
        </CardHeader>
      </Card>
    </section>
  );
}
