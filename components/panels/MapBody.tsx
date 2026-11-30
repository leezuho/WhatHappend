import { getDict, type Locale } from "@/lib/i18n";
import { getMapEvents } from "@/lib/queries";
import { EmptyState } from "@/components/ui/Panel";
import { MapView } from "./MapView";

// On its own, apart from ContentPanels: the Vietnam page imports that file's gold, exchange-rate and breadth blocks,
// and with MapView imported there it loaded the 1.1 MB map library (295 KB gzipped) without drawing a map.

export async function MapBody({ lang }: { lang: Locale }) {
  const d = getDict(lang);
  const events = await getMapEvents(lang);
  if (!events.length) return <EmptyState lang={lang} />;
  return (
    <MapView
      events={events}
      locale={lang}
      labels={{
        groups: { quake: d.map.quake, hazard: d.map.hazard, news: d.map.news },
        alert: d.map.alert,
        list: d.map.list,
        map: d.map.map,
        alerts: d.map.alerts,
        alertsHint: d.map.alertsHint,
        world: d.map.world,
        globe: d.map.globe,
        flat: d.map.flat,
        fade: d.map.fade,
        pulse: d.map.pulse,
        levels: d.map.levels,
      }}
    />
  );
}
