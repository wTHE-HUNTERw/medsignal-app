# Web research with the existing Gemini API

The app uses Gemini 3.8 Flash (`gemini-3.8-flash`), the native generateContent
endpoint and server-side `GEMINI_API_KEY`. No new provider, SDK or secret is needed.
Google documents the built-in tool here:
https://aistudio.google.com/docs/google-search?generate-content=true

## Behavior

- Potential information questions are semantically routed by Gemini. Routine
  updates, yes/no, dispatch status, repair requests and off-topic questions do
  not trigger Google Search when the classifier follows its contract.
- The supported research topics are general radiation protection, electrical
  safety, infection prevention, maintenance principles and how to consult device
  alerts. This is deliberately not unrestricted research or a device-specific
  recall checker. A long question alone is not a reason to search.
- Only fixed public queries are sent to the search-enabled call. Case history,
  hospital names, device serials and arbitrary user/model-generated queries are
  never passed to Google Search. The routing call uses the existing filtered
  text-only Gemini integration.
- The search-enabled call asks for authoritative sources, not technical steps.
  Search metadata must include queries, valid citation supports, HTTPS sources
  and the Google suggestions widget. A separate tool-free model review must
  accept the explanation. Failed, blocked or incomplete output is not shown as
  verified research. This model-based review is defense in depth, not a proof
  of medical correctness or official document applicability.
- New known hazards get their immediate safety warning without waiting for web
  research. Other ordinary triage completes before research is appended. Web
  answers cannot change status, priorities, approvals, work orders or safety
  dispositions. Initial information questions and later messages are supported.
- Both hospital and operations views display numbered sources and Google search
  suggestions. Provider HTML is isolated in a script-free, opaque-origin sandbox
  with a restrictive CSP; it is not injected into the host document.
- Revision checks discard stale responses; completed turn retries reuse the
  recorded result. Up to three research outcomes per case are allowed. This is
  a case-level application guard, not a strict provider query/billing quota:
  Gemini can execute multiple queries and concurrent requests may duplicate work.

## Deployment and cost

Search is enabled by default. Set server-side `MEDSIGNAL_WEB_SEARCH_ENABLED=false`
to disable it without changing the existing key. This does not disable intake
extraction or contextual safety conversation. No database migration is needed:
the optional research fields are stored in the existing case JSON document.

An eligible question normally uses three model requests for routing, a grounded
answer and safety review. Routing and review use low thinking. The grounded
answer uses medium thinking. Each request has a ten-second timeout. Google Search
may have additional charges and project quotas; configure billing alerts in the
existing Google project. A 403/429 or unsupported tool response degrades to an
explicit unavailable message, with no provider/model substitution.

All automated tests mock Google. Before production, deploy with the existing
secret and verify a grounded query, clickable citations, visible suggestions,
provider failure and immediate emergency handling. Actual account entitlement,
Google billing and production UI must be checked on the deployed app.

Suggested demo: report an explosion, then ask “¿Qué significa radiación
ionizante?”. The initial emergency warning remains; the later explanation must
include numbered sources while the case stays P1 and safety-escalated. Asking
“¿Ya viene alguien?” must not invent a dispatch.
