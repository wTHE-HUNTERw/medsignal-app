import { useState, type MouseEvent, type ReactNode } from "react";
import { Menu, Moon, QrCode, Sun, X } from "lucide-react";
import { roleNames, type Session } from "@/lib/session";
import { useColorScheme } from "@/lib/theme";

type Navigation = { onNavigate: (path: string) => void };

function Link({
  to,
  onNavigate,
  children,
  className,
  active,
}: Navigation & {
  to: string;
  children: ReactNode;
  className?: string;
  active?: boolean;
}) {
  function follow(event: MouseEvent<HTMLAnchorElement>) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    onNavigate(to);
  }
  return (
    <a href={to} onClick={follow} className={className} aria-current={active ? "page" : undefined}>
      {children}
    </a>
  );
}

const brand = (
  <>
    <span
      aria-hidden="true"
      className="relative grid size-10 place-items-center bg-brand-cobalt font-display text-xl font-bold text-white"
    >
      <span className="absolute top-0 right-0 size-2.5 bg-brand-accent" />
      MS
    </span>
    <span className="font-display text-2xl leading-none font-bold">
      MedService <span className="text-brand-cobalt dark:text-blue-400">Agent</span>
    </span>
  </>
);

export function SiteHeader({
  path,
  session,
  onNavigate,
}: Navigation & { path: string; session: Session | null }) {
  const [open, setOpen] = useState(false);
  const { theme, toggle } = useColorScheme();
  const themeLabel = theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro";
  const links = [
    { to: "/", label: "Inicio" },
    { to: "/equipo", label: "Portal hospital" },
    { to: "/panel", label: session ? roleNames[session.role] : "Panel de servicio" },
  ];
  const follow = (to: string) => {
    setOpen(false);
    onNavigate(to);
  };
  const nav = links.map(({ to, label }) => {
    const active =
      to === "/"
        ? path === "/"
        : path === to ||
          path.startsWith(`${to}/`) ||
          (to === "/equipo" && /^\/(r|serie|casos)\//.test(path));
    return (
      <Link
        key={to}
        to={to}
        onNavigate={follow}
        active={active}
        className={`flex min-h-11 items-center rounded-lg px-3.5 font-semibold transition-colors ${active ? "bg-brand-cobalt/10 text-brand-cobalt dark:bg-blue-500/15 dark:text-blue-300" : "text-slate-700 hover:bg-slate-100 hover:text-brand-cobalt dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-blue-300"}`}
      >
        {label}
      </Link>
    );
  });
  return (
    <header className="sticky top-0 z-50 border-b border-slate-200/90 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-950/95">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          to="/"
          onNavigate={follow}
          className="flex items-center gap-3 rounded-lg text-brand-navy dark:text-slate-100"
        >
          {brand}
        </Link>
        <nav className="hidden items-center gap-1.5 md:flex" aria-label="Navegación principal">
          {nav}
        </nav>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="action-secondary min-w-11 px-2.5 sm:px-3"
            onClick={toggle}
            aria-label={themeLabel}
            aria-pressed={theme === "dark"}
            title={themeLabel}
          >
            <Moon size={18} aria-hidden="true" className="dark:hidden" />
            <Sun size={18} aria-hidden="true" className="hidden dark:block" />
          </button>
          <Link to="/equipo" onNavigate={follow} className="action hidden md:inline-flex">
            <QrCode size={18} aria-hidden /> Reportar falla
          </Link>
          <button
            type="button"
            className="action-secondary px-3 md:hidden"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Cerrar menú" : "Abrir menú"}
          >
            {open ? <X size={22} aria-hidden /> : <Menu size={22} aria-hidden />}
          </button>
        </div>
      </div>
      {open && (
        <nav
          id="mobile-nav"
          className="space-y-1 border-t border-slate-200 bg-white p-3 md:hidden dark:border-slate-800 dark:bg-slate-950"
          aria-label="Navegación móvil"
        >
          {nav}
          <Link to="/equipo" onNavigate={follow} className="action mt-2 w-full justify-center">
            <QrCode size={18} aria-hidden /> Reportar falla
          </Link>
        </nav>
      )}
    </header>
  );
}

export function SiteFooter({ onNavigate }: Navigation) {
  return (
    <footer className="border-t border-white/10 bg-brand-navy text-slate-200 dark:border-slate-800">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-5 px-4 py-8 sm:px-6 lg:px-8">
        <div>
          <p className="font-display text-xl font-bold text-white">MedService Agent</p>
          <p className="mt-1 text-sm text-slate-300">Mantenimiento de equipos biomédicos</p>
          <p className="mt-1 text-sm text-slate-300">Desarrollado por Grupo Tensor IA</p>
        </div>
        <nav
          className="flex flex-wrap gap-x-5 gap-y-3 text-base"
          aria-label="Enlaces de pie de página"
        >
          <Link
            to="/"
            onNavigate={onNavigate}
            className="min-h-11 inline-flex items-center hover:underline"
          >
            Inicio
          </Link>
          <Link
            to="/equipo"
            onNavigate={onNavigate}
            className="min-h-11 inline-flex items-center hover:underline"
          >
            Reportes del hospital
          </Link>
          <Link
            to="/panel"
            onNavigate={onNavigate}
            className="min-h-11 inline-flex items-center hover:underline"
          >
            Panel de servicio
          </Link>
        </nav>
      </div>
    </footer>
  );
}
