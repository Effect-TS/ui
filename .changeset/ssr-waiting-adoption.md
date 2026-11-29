---
"@effect/ui": patch
---

`ssr` compares an instance that waited for its Layer against the state it adopted, so an update from a `beforeCommit` mount, such as an open `Dialog` showing, is no longer reported as a mismatch. Its adoption checks also no longer depend on what `logSize` keeps.
