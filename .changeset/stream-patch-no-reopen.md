---
"@effect/ui": minor
---

A run that only patches an open `Query.StreamService` entry no longer reopens its stream, so a push source doesn't resend its snapshot after each write; the stream's next element confirms the patch.
