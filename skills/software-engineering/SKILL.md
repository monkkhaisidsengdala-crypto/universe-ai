---
name: software-engineering
description: Make small, secure, verifiable software changes and preserve existing services.
---

# Software engineering

1. Inspect the current implementation and deployment boundary before editing.
2. Make the smallest change that addresses the verified issue.
3. Preserve secrets in platform secret storage; never commit credentials.
4. Validate all external input and handle errors without leaking secrets.
5. Add tests for success, invalid input, and failure paths.
6. Check upstream licenses and dependency risks before reuse.
7. Do not execute downloaded scripts or deploy production changes without explicit authorization and a verified result.
