import { createFileRoute } from "@tanstack/react-router";
import { ClientView, useApp } from "@/lib/app-context";
import { Identify } from "@/views/Hospital";

export const Route = createFileRoute("/equipo")({
  head: () => ({
    meta: [
      { title: "Identificar equipo · MedService Agent" },
      {
        name: "description",
        content: "Busca un equipo por número de serie o QR para abrir un reporte de falla.",
      },
      { property: "og:title", content: "Identificar equipo · MedService Agent" },
      {
        property: "og:description",
        content: "Busca un equipo por número de serie o QR para abrir un reporte de falla.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  const { navigate, demo } = useApp();
  return (
    <ClientView>
      <Identify onNavigate={navigate} demo={demo} />
    </ClientView>
  );
}
