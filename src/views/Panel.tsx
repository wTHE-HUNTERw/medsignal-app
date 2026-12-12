import { segment } from "@/lib/api";
import { useApp } from "@/lib/app-context";
import { Workspace } from "@/components/Workspace";
import { CaseWorkspace, Operations, SignIn } from "./Operations";

export function PanelView({ path }: { path: string }) {
  const { session, demo, changeSession, navigate } = useApp();
  const [subsection, id, extra] = path.split("/").filter(Boolean);
  if (!session)
    return (
      <SignIn
        demo={demo}
        onSession={(profile) => {
          changeSession(profile);
          if (profile.role === "HOSPITAL") navigate("/equipo");
        }}
      />
    );
  if (id && !extra && (subsection === "casos" || subsection === "ordenes"))
    return (
      <CaseWorkspace
        key={path}
        session={session}
        id={segment(id)}
        order={subsection === "ordenes"}
        onNavigate={navigate}
      />
    );
  if (id || (subsection && !["aprobaciones", "ordenes"].includes(subsection)))
    return (
      <Workspace title="Página no encontrada">
        <button className="action" onClick={() => navigate("/")}>
          Volver al inicio
        </button>
      </Workspace>
    );
  const area =
    session.role === "TECHNICIAN" || subsection === "ordenes"
      ? "orders"
      : subsection === "aprobaciones" && session.role !== "ADMIN"
        ? "approvals"
        : "queue";
  return (
    <Operations
      key={area}
      section={area}
      session={session}
      onNavigate={navigate}
      onLogout={() => changeSession(null)}
    />
  );
}
