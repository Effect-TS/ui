---
"@effect/ui-kit": patch
---

`ToastProvider` timers also pause while the page is hidden, a closing toast leaves even when its root runs an infinite animation, a height-only resize no longer re-measures a toast and cuts its height transition short, and high-priority toasts are announced through an assertive live region that is always present.
