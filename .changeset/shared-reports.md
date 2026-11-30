---
"@effect/ui": minor
---

Shared state gains optional owners, reports and `onChange`.

- `shares` takes `{ value, collects: { schema, onChange } }`. Each reader's `reads` entry may give a `report` from its Model and props. The owner reads every mounted reader's report as `collected` in `shares`'s `value`, `p` and `---
  "@effect/ui": minor

---

Shared state gains optional owners, reports and `onChange`.

, as the last render pass settled them. The optional `collects.onChange` is dispatched, as an `Update` with source `Collected`, once a render pass has nothing left to render and the reports differ from the last ones. A server render ships the owner's reports under `~reported` in the page state, so hydration sends `onChange` again only when the client's reports differ, readers that didn't mount included. An owner whose reports Schema holds a `Schema.Redacted` can't ship them and is deferred with its subtree.

- A `reads` entry may be `{ owner, optional: true }`. With no owner above, the read is `undefined`, a send to the owner is logged as `SendDropped` with the new reason `absent`, and the component doesn't require `Component.Shared<typeof Owner>`.
- A `reads` entry's `onChange` is the reader's message when the owner's value changes. Changes are delivered in one round per owner before the next render, so a reader gets at most one message per round with the latest value. The message's log source is `Shared`, pointing at the owner's entry that changed the value. An owner may be listed under several names, but `define` throws when more than one of them has an `onChange`.
- An owner that sends more than 100 `collects.onChange` messages or rounds of its readers' `onChange` in one flush fails, with `in: "shares"`, so a report and value that answer each other can't loop forever. A reader whose `report` or `onChange` throws fails with the new `in: "shared"`.
- Stories and scenes give readers `given(model, queries, shared)` and a `shared` step that sends `onChange`, and record `reports`. A headless owner's scene has a `collected` step.
- The Wire gains the sources `Shared` and `Collected`, and `MessageLog.wireVersion` is now `5`.
