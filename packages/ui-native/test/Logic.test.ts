import { Command, Component, UiSchema } from "@effect/ui"
import * as BackHandler from "@effect/ui-native/kit/BackHandler"
import * as Vibration from "@effect/ui-native/kit/Vibration"
import * as Native from "@effect/ui-native/Native"
import { Story } from "@effect/ui/testing"
import { assert, describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"

const NoteMessage = UiSchema.TaggedEnum({ Failed: { reason: Schema.String } })

const NoteLogic = Component.define({
  name: "Note",
  model: Schema.Struct({ error: Schema.NullOr(Schema.String) }),
  message: NoteMessage
}).logic({
  init: () => ({ error: null }),
  update: { Failed: ($, { reason }) => $.evolve({ error: reason }) }
})

const NativeMessage = UiSchema.TaggedEnum({ PressedBack: {} })
const vibrate = Vibration.Vibrate.make({}).pipe(Command.asNoop)

const Note = Native.component(NoteLogic, { message: NativeMessage }).make({
  update: {
    Failed: ($) => $.run(vibrate),
    PressedBack: ($) => $.evolve({ error: null })
  },
  subscriptions: (
    { model }
  ) => [
    model.error !== null && BackHandler.onPress(NativeMessage.PressedBack())
  ],
  view: (h, model) => h.text.children(model.error ?? "")
})

describe("Native.component(logic)", () => {
  it.effect("vibrates after the logic's handler, and Back clears the error", () =>
    Effect.gen(function*() {
      const story = yield* Story.make(Note, {})
      story.send(NoteMessage.Failed({ reason: "Offline" })).expectExact(vibrate)
        .resolve(Vibration.Vibrate, undefined)
      assert.strictEqual(story.model.error, "Offline")
      story.subscription(story.subscriptions[0], NativeMessage.PressedBack())
      assert.strictEqual(story.model.error, null)
    }))
})
