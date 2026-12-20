# Universe AI Cognitive Architecture

## Goal
Build a modular, auditable AI system that can plan, retrieve memory, select skills, use approved tools, evaluate outcomes and propose improvements.

This architecture does not claim consciousness, emotions or human-equivalent understanding. The language model performs language reasoning; the cognitive core coordinates context, memory and safeguards.

## Layers
1. Model layer — Gemini generates language and reasons from supplied context.
2. Cognitive core — cognitive-core.js classifies tasks, prepares plans and checks response quality.
3. Memory layer — Cloudflare D1 stores approved knowledge, history and feedback.
4. Skill layer — skill-engine.js selects allowlisted instructions, not arbitrary executable plugins.
5. Tool layer — explicit allowlisted integrations; consequential actions require authorization.
6. Reflection layer — candidate learning events remain pending_review.
7. Evaluation layer — tests and human review validate changes before release.

## Request lifecycle
input -> classify -> retrieve memory -> select skills -> plan -> model response -> review -> answer -> feedback/reflection

## Extension contract
Every skill needs a unique ID, description, bounded instructions, source/license record when adapted, and tests. Never load arbitrary internet scripts into the Worker. Review code, dependencies, license and permissions before enabling a plugin.

## Integration status
The cognitive core is implemented as repository modules. The production Cloudflare Worker is managed separately and must be updated to import and call these modules before live chat uses them. D1 schema changes must be deliberate. No production deployment or live integration is claimed by this commit.

## Next integration sequence
1. Store the exact production Worker source in this repository without secrets.
2. Import prepareCognition, reviewResponse and createReflection.
3. Retrieve approved D1 knowledge and pass it into prepareCognition.
4. Add plan and skill instructions to Gemini system instructions.
5. Store reflection events with size limits and pending-review status.
6. Run tests and verify all API routes.
7. Deploy the Worker and verify live behavior.
