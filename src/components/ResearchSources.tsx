type Research = { sources: { title: string; url: string }[]; searchSuggestions: string };

export function ResearchSources({ research }: { research?: Research }) {
  if (!research) return null;
  return (
    <section className="mt-3 space-y-2" aria-label="Fuentes de la consulta web">
      <p className="text-sm font-semibold dark:text-slate-100">Fuentes consultadas</p>
      <ol className="space-y-1 text-sm">
        {research.sources.map((source, index) => {
          // Defense in depth for legacy/malformed documents: never render active schemes.
          if (!source.url.startsWith("https://")) return null;
          return (
            <li key={source.url}>
              <a
                className="underline wrap-anywhere dark:text-blue-300 dark:hover:text-blue-200"
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                [{index + 1}] {source.title}
              </a>
            </li>
          );
        })}
      </ol>
      <iframe
        title="Sugerencias de Google Search"
        className="h-40 w-full border-0"
        sandbox="allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        srcDoc={
          "<!doctype html><html><head><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; base-uri 'none'; form-action 'none'\"></head><body>" +
          research.searchSuggestions +
          "</body></html>"
        }
      />
    </section>
  );
}
