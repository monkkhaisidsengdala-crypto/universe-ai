# Universe AI

Universe AI is a mobile-friendly AI chat frontend connected to a Cloudflare Worker API.

## Live services

- Frontend: https://universe-ai.pages.dev/
- Worker API: https://universe-ai-api.monkkhaisidengdala.workers.dev/
- Chat endpoint: `POST /api/chat`
- Knowledge endpoint: `GET /api/knowledge`
- Knowledge submission: `POST /api/learn`
- Feedback endpoint: `POST /api/feedback`

## Architecture

- Frontend: `index.html`, hosted on Cloudflare Pages.
- API: Cloudflare Worker, currently deployed separately from this repository.
- AI: Gemini API called from the Worker. Keep the API key in the Worker secret `GEMINI_API_KEY`; never place secrets in frontend files or GitHub.
- Persistent knowledge and feedback: Cloudflare D1, bound to the Worker as `DB`.
- Learning utilities: `learning-engine.js`.

## Learning engine

`learning-engine.js` provides reusable utilities for:
- Thai/English query normalization and keyword expansion.
- Query analysis and retrieval planning.
- HTTPS source allowlist validation.
- Creating knowledge records in `pending_review` status.
- Evidence quality scoring.
- Feedback validation and improvement suggestions.

Important: this module is a library in the repository. It is **not yet imported by the live Worker**, so changes to this file alone do not change live API behavior. The Worker currently has its own keyword expansion and API handlers. Integration requires a separate Worker update and deployment.

Knowledge is never automatically approved by the learning utilities. Review proposed records before approving them in D1.

## Deploy frontend

Cloudflare Pages can deploy the repository from GitHub. The site is static and uses no build command.

## Safety

- Never commit API keys, tokens, or other secrets.
- Keep `GEMINI_API_KEY` in Cloudflare Worker Secrets.
- Keep the D1 binding name `DB` unchanged unless the Worker code is updated too.
- Feedback is stored for evaluation; it does not train or fine-tune Gemini automatically.
