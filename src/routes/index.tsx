import { createFileRoute } from "@tanstack/react-router";
import { HomeShowcase } from "@/components/HomeShowcase";
import { useApp } from "@/lib/app-context";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Plataforma de Servicio Biomédico · MedService Agent" },
      {
        name: "description",
        content:
          "Reporta fallas de equipo médico por QR o número de serie y coordina cada visita técnica.",
      },
      { property: "og:title", content: "Plataforma de Servicio Biomédico · MedService Agent" },
      {
        property: "og:description",
        content:
          "Reporta fallas de equipo médico por QR o número de serie y coordina cada visita técnica.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const { navigate, demo } = useApp();
  return <HomeShowcase onNavigate={navigate} demo={demo} />;
}
