# Contextual safety conversation

Safety escalation blocks operational actions, not conversation. Initial known
hazards still receive an immediate deterministic warning. New hazard categories
receive a renewed warning; repeated categories no longer restart that template.

Following messages use the existing Gemini endpoint, model and GEMINI_API_KEY.
The model reads the original complaint and recent author-labelled conversation,
interprets the latest intent, and selects a validated response and a relevant
question. It cannot generate arbitrary repair advice, authorize use, dispatch a
technician, change priority or clear the safety hold. Radioactivity is a possible
reported hazard, never a diagnosis confirmed by this chat. Unknown initial hazards
remain handled by the existing Gemini danger extraction and server escalation.

The response vocabulary is intentionally bounded, not a general-purpose chatbot.
If Gemini is unavailable or returns invalid output, the case remains blocked and
the chat offers to document updates without technical troubleshooting. Conversation
requests time out after eight seconds. Provider requests are outside transaction
retries; revision and timeline checks prevent stale or duplicate responses from
being appended. Timeline records identify GEMINI versus RULES responses.

Run `npm test`, `npx tsc --noEmit`, and `npm run build` before release. Tests mock
the provider; production behavior still requires deployment with the existing
server-side secret and an end-to-end check in the deployed application.
