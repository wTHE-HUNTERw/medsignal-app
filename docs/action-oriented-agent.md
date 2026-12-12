# Action-oriented agent: scope and operation

This is a bounded service-preparation agent, not an autonomous repair or dispatch
system. It uses the existing Gemini model and server-side key. No new provider,
secret, database table, dependency or public AI endpoint has been introduced.

## Real tools and execution boundaries

The agent identifies the case's device, interprets the report, consults its
contract/warranty and service history, searches approved model-specific documents,
checks available referenced parts, and identifies certified regional technicians
with future availability. These are actual reads of the configured catalog; the
current catalog is synthetic demo data, not a newly connected CRM or live ERP.

After extraction, Gemini may select up to three next read-tool actions. Each
decision sees the already executed tool names, result counts and missing fields.
The server supplies the allowed tools, enforces the document-before-inventory
dependency, removes executed tools and owns all tenant/device scope. The model
cannot supply IDs, SQL, arbitrary URLs or write arguments. Invalid, repeated,
unavailable or timed-out decisions fall back to the remaining local workflow.
There are at most five catalog reads after identification/extraction. Extraction
has its existing eight-second timeout; each planning request has four seconds.

With sufficient information and a free candidate slot, the server saves a real
draft work order and pending SCHEDULE approval through the existing transaction.
It does not approve, reserve/confirm a visit, dispatch, send notifications, execute
repairs or release safety holds. No technician/slot means no invented order:
the case remains for coordination. Approval and execution retain existing role,
payload-hash, safety and availability checks.

## Guiding the hospital

Questions are selected from genuinely missing fields, not from a universal first
message. Unknown impact is contextualized to the reported symptom; known downtime
skips directly to missing backup information; transducer scope comes after
operational prerequisites. Complete reports proceed without a questionnaire.
Questions never request new physical tests. Internal questionField metadata ties
brief yes/no responses to their meaning, independently of wording or interleaved
informational responses. Legacy exact-text questions remain supported. Repeating
the same unresolved field hands the case to coordination instead of rephrasing
an endless question loop. Model observations do not override server safety rules.

## Visible activity

RUNNING/OK/FAILED tool traces are persisted before and after the actual operation,
outside model calls and optimistic retry callbacks. The latest run's public
projection exposes only server-defined labels, safe result counts and outcomes,
not raw tool results, internal reasoning, technician identities or private
contract terms. The panel is present in both Hospital and Operations and uses
their existing polling. Committed safety and web-research outcomes also appear.
No successful steps are pre-populated as an animation.

The report screen first creates a deferred case, finishes any photo upload, then
navigates to Tracking. A session-scoped auto-start marker submits that newly
requested case once, with a stable idempotency key, while Tracking polls progress.
Older drafts and failed/incomplete uploads are not automatically submitted.
All analysis remains awaited within its HTTP request; no background timer or
unmanaged long-lived job has been added. Very fast local runs may finish between
polls; their completed trace is still visible.

Progress checkpoints and final writes check the captured report revision and run
state. New evidence, safety escalation or terminal state prevents stale output
from creating an order. Partial reads may remain in the audit, but incomplete
write actions are not shown as performed.

## Verify and deploy

Run `npm run typecheck`, `npm test`, and `npm run build`. Automated tests mock
Gemini and exercise planning budgets/allowlists, real draft/approval creation,
missing availability, stale output, contextual questions, UI activity and
idempotent initialization in React Strict Mode. The optional API fields support
existing case documents without a migration.

On deployment with the existing secret, check:

1. "Hace ruido" and "La pantalla se ve rara" lead to contextual impact questions.
2. "No enciende" asks about backup, not whether it is unavailable again.
3. "No funciona. Sin respaldo" produces a saved draft and pending approval.
4. The hospital never sees an unapproved proposed slot as a confirmed visit.
5. A new danger interrupts preparation and shows the safety block.
6. The Activity panel reflects actual backend progress and fallback outcomes.

Production catalog/CRM connections, deployment/network behavior, and real-model
quality still need environment-specific validation. Additional planning requests
consume the existing Gemini project's quota and billing.
