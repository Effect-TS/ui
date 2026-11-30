import type { Component } from "@effect/ui"
import { OpenTui, OpenTuiCommand } from "@effect/ui-opentui"
import { OpenTuiPlay } from "@effect/ui-opentui/testing"
import type { Play, TestHost } from "@effect/ui/testing"
import { Case, Locator } from "@effect/ui/testing"
import { type Effect, Schema, type Scope } from "effect"
import { describe, expect, it } from "tstyche"

const Ref = OpenTui.ref("Name", "input")

const Field = OpenTui.component({
  name: "Field",
  model: Schema.String,
  message: Schema.Literals(["Focus", "Done"])
}).make({
  init: () => "",
  update: ($, message) =>
    message === "Focus"
      ? $.run(OpenTuiCommand.focus(Ref, () => "Done" as const))
      : $.model,
  view: (h, value) => h.input.ref(Ref).value(value)
})

type FieldPlay = Effect.Effect<
  OpenTuiPlay.OpenTuiPlay<
    Component.Model<typeof Field>,
    Component.Message<typeof Field>,
    Component.Events<typeof Field>
  >,
  Play.StepError,
  TestHost.TestHost | Scope.Scope
>

describe("OpenTuiPlay", () => {
  it("make and fromCase need no OpenTui.Host, and return an OpenTuiPlay", () => {
    expect(OpenTuiPlay.make(Field, {})).type.toBe<
      Effect.Effect<
        OpenTuiPlay.OpenTuiPlay<string, "Focus" | "Done", never, {}>,
        Play.StepError,
        TestHost.TestHost | Scope.Scope
      >
    >()
    const cases = Case.make(Field, { empty: { props: {} } })
    expect(OpenTuiPlay.fromCase(cases.empty)).type.toBe<FieldPlay>()
  })

  it("offers the OpenTUI steps and matchers", () => {
    const play = {} as OpenTuiPlay.OpenTuiPlay<string, "Focus" | "Done", never>
    expect(play.pressKey).type.toBeCallableWith("down", { ctrl: true })
    expect(play.click).type.toBeCallableWith("Save", { button: 2 })
    const list = Locator.tag("select")
    expect(play.scroll).type.not.toBeCallableWith(list, "sideways")
    expect(play.expect(list).toBeFocused).type.toBeCallableWith()
    expect(play.expect(list).toHaveSelectedIndex).type.toBeCallableWith(1)
  })
})
