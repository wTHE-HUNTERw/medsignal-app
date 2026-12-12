# Service agent reliability

## Provider and credentials

The agent calls Gemini 3.8 Flash (`gemini-3.8-flash`) through the existing
`generateContent` API and server-side `GEMINI_API_KEY`.

The current native Gemini path is preserved to avoid changing deployments.
The repository's Lovable guidance mentions a gateway; confirm the deployment's
intended integration with the owner before a separate gateway migration.

## Skill integration

`skills/medical-device-service/SKILL.md` is bundled with Vite's raw import on the
server and included in the existing Gemini extraction request. A missing skill
causes a build failure rather than silently loading a placeholder. Its version
is recorded on agent runs. It is a bounded text extractor; the application
performs catalog reads, policy evaluation and approved service actions.

## Observable changes

- Local safety denials and enumerations are handled without suppressing hazards
  in a following contrast or sentence.
- Gemini supplies validated observations and actions already taken, rather than
  only a decorative summary. Priority and approval remain server-controlled.
- Extracted source facts must be literal quotations from the redacted reports.
- The original complaint remains in model context alongside recent replies.
- Truncated or invalid provider output is rejected. Multipart text is joined and
  thought parts are excluded.
- Local fallback remains available. Operations see a safe fallback indicator;
  no provider response body, secret or raw exception is exposed.
- Impact and backup availability take precedence over transducer questions.
- Unresolved required information blocks automatic work-order preparation.
- Repeated questions or six unanswered question turns refer the case to a
  coordinator. They do not create a fictitiously complete order.
- Run metadata distinguishes Gemini from local rules.
- Photos remain private evidence for technical staff. They are not transmitted
  to a model; the hospital UI explicitly explains this limitation.
- After a completed answer, the hospital can confirm it was clear or continue
  in the same conversation. The choice stays in the browser tab and leaves
  the case and its work order unchanged. Required questions and safety reviews
  take precedence.

## Verification

```sh
GEMINI_API_KEY='' npm test
npx tsc --noEmit
npm run build
```

Tests mock all Gemini responses; no paid or credentialed model call is needed.
Regression coverage includes negations, positive hazards after denials, more
than two required questions, ambiguous answers, incomplete order prevention,
skill prompt inclusion, fallback, literal evidence and multipart/truncated output.

## Deployment acceptance

After deployment, the operator should exercise the following with synthetic data:

1. Confirm operations shows Gemini when the already configured secret works.
2. Confirm an absent/invalid provider configuration shows local fallback.
3. Report “Sin humo, ni chispas ni olor a quemado” and confirm no false P1.
4. Report “No hay humo, pero sí chispas” and confirm safety escalation.
5. Reply ambiguously to backup availability and confirm no complete order is
   prepared without coordinator review.
6. Confirm the private photo remains accessible only to authorized users.

The repository remains a synthetic-data demo: its catalog, demo role tokens,
technician windows and contracts have not become production CRM integrations.
This revision improves reliability; production readiness still requires replacing
demo authentication/data and validating manufacturer procedures and deployed
provider behavior. No live hospital data or credentials were used in tests.
