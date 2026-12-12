import { createFileRoute } from "@tanstack/react-router";
import { ClientView } from "@/lib/app-context";
import { PanelView } from "@/views/Panel";

export const Route = createFileRoute("/panel/$")({
  head: () => ({
    meta: [
      { title: "Panel de servicio · MedService Agent" },
      { name: "description", content: "Cola de casos, aprobaciones y órdenes de trabajo." },
      { property: "og:title", content: "Panel de servicio · MedService Agent" },
      { property: "og:description", content: "Cola de casos, aprobaciones y órdenes de trabajo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  const { _splat } = Route.useParams();
  return (
    <ClientView>
      <PanelView path={_splat ?? ""} />
    </ClientView>
  );
}
