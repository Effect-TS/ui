---
"@effect/ui": patch
---

A query's fetcher or stream can now read other query entries in a mounted tree. `toLayer` accepts a fetcher with requirements, captures them when the Layer is built, and each fetch gets `Query.Cache` from the cache running it.
