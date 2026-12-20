---
name: feedback-analysis
description: Analyze user ratings and answer examples to identify quality trends and propose testable improvements.
---

# Feedback analysis

1. Validate ratings and exclude malformed records.
2. Report sample size and rating distribution, not only the average.
3. Segment by task type and language when enough examples exist.
4. Inspect low-rated examples before inferring a cause.
5. Propose a measurable change and a small regression test set.
6. Do not rewrite trusted knowledge or change prompts automatically.
7. Require human approval before promoting knowledge or changing production behavior.
