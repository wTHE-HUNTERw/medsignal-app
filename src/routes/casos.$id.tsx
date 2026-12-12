import { createFileRoute } from "@tanstack/react-router";
import { ClientView, useApp } from "@/lib/app-context";
import { Tracking } from "@/views/Hospital";

export const Route = createFileRoute("/casos/$id")({
  head: () => ({
    meta: [
      { title: "Seguimiento del caso · MedService Agent" },
      {
        name: "description",
        content: "Consulta el estado de tu reporte y responde las preguntas del servicio.",
      },
      { property: "og:title", content: "Seguimiento del caso · MedService Agent" },
      {
        property: "og:description",
        content: "Consulta el estado de tu reporte y responde las preguntas del servicio.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  const { id } = Route.useParams();
  const { navigate, session } = useApp();
  return (
    <ClientView>
      <Tracking key={id} id={id} session={session} onNavigate={navigate} />
    </ClientView>
  );
}
