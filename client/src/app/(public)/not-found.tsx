import { RouteFeedback } from "@/components/route-feedback";
import { getLocale } from "@/lib/server-preferences";
import { websiteCopy } from "@/lib/website-copy";

export default async function PublicNotFound() {
  const locale = await getLocale();
  return (
    <RouteFeedback
      language={locale}
      title={new Intl.NumberFormat(locale, { useGrouping: false }).format(404)}
      description={websiteCopy[locale].notFound}
    />
  );
}
