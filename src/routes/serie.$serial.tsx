import { createFileRoute } from "@tanstack/react-router";
import { ClientView, useApp } from "@/lib/app-context";
import { Report } from "@/views/Hospital";

export const Route = createFileRoute("/serie/$serial")({
  head: () => ({
    meta: [
      { title: "Reportar una falla · MedService Agent" },
      {
        name: "description",
        content: "Describe la incidencia del equipo y adjunta una fotografía.",
      },
      { property: "og:title", content: "Reportar una falla · MedService Agent" },
      {
        property: "og:description",
        content: "Describe la incidencia del equipo y adjunta una fotografía.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  const { serial } = Route.useParams();
  const { navigate, demo, session } = useApp();
  return (
    <ClientView>
      <Report
        key={serial}
        kind="serial"
        value={serial}
        session={session}
        demo={demo}
        onNavigate={navigate}
      />
    </ClientView>
  );
}
