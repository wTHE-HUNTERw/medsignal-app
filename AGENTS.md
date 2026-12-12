<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## MedService (migrated app)
- The service API lives in src/lib/medservice/*.server.ts behind one catch-all route, src/routes/api/v1/$.ts; the browser calls it over REST (src/lib/api.ts). Why: keeps the original API contract (public/openapi.json) and role/case-token checks.
- Cases are one jsonb document per row in public.service_requests, accessed only by server code with the admin client (RLS on, no client policies); writes use optimistic concurrency on `version`. Why: mirrors the original document store.
- Analysis jobs run inside the request (handleApi awaits svc.drain()); no background timers. Why: the worker keeps no long-lived processes.
- Panel sign-in uses the demo role tokens in config.server.ts; there are no user accounts. Why: the source app is a synthetic-data demo.
- Photos go to the private `case-photos` bucket, checked by file signature, not re-encoded. Why: native image libraries do not run on the worker.
- tsconfig: exactOptionalPropertyTypes off, lib ES2023. Why: ported domain code assigns undefined to optional fields and uses findLast.
- Views that read sessionStorage while rendering are wrapped in ClientView (src/lib/app-context.tsx). Why: avoids hydration mismatches.
- Gemini (gemini-3.5-flash-lite, native generateContent, GEMINI_API_KEY) returns a summary and validated observations about operational impact, backup availability and possible danger. Keep the request text-only and filtered. The server checks known hazards first, applies the priority rules, and controls escalation, approvals and closure. Preserve the local fallback and do not expose a standalone AI route.
