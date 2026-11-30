import { run } from "../../../ui-devtools/test/browser/run.mts"

await run("dialog", async ({ browser, expect, failures, url }) => {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } })
  page.on("pageerror", (error) => failures.push("page error " + String(error)))

  await page.goto(url + "dialog.html")
  const visible = await page.getByRole("dialog").waitFor({
    state: "visible",
    timeout: 2000
  }).then(() => true, (error) => String(error).split("\n")[0])
  expect(
    visible === true,
    "An open dialog's role element is visible",
    visible
  )

  // An exiting dialog is inert, so its portal leaves the page pressable.
  await page.goto(url + "dialog.html?holdExit")
  await page.locator("[data-dialog-portal] input").waitFor()
  await page.keyboard.press("Escape")
  await page.waitForTimeout(100)
  const hit = await page.evaluate(() => {
    const input = document.querySelector("[data-dialog-portal] input")
    const { x, y } = input.getBoundingClientRect()
    return document.elementFromPoint(x + 1, y + 1).closest(
      "[data-dialog-portal]"
    )
      === null
  })
  expect(hit, "A press passes through an exiting dialog to the page", hit)

  await page.goto(url + "dialog.html?shadow")
  await page.locator("[data-dialog-portal] input").waitFor()
  await page.mouse.click(400, 300)
  await page.waitForTimeout(100)
  const openAfterPress = await page.locator("[data-dialog-portal]").count()
  expect(
    openAfterPress === 0,
    "A press outside closes a modal dialog in a shadow root",
    openAfterPress
  )

  await page.goto(url + "dialog.html?shadow")
  await page.locator("[data-dialog-portal] input").waitFor()
  await page.evaluate(() => {
    const host = document.getElementById("root")
    host.tabIndex = 0
    host.focus()
  })
  await page.keyboard.press("Escape")
  await page.waitForTimeout(100)
  const openAfterEscape = await page.locator("[data-dialog-portal]").count()
  expect(
    openAfterEscape === 0,
    "Escape closes a modal dialog while its shadow host has focus",
    openAfterEscape
  )

  // Keys typed after an iframe shown above the modal takes focus stay in the
  // dialog, as the iframe's own document sends the dialog no focus events.
  await page.goto(url + "dialog.html")
  await page.locator("[data-dialog-portal] input").waitFor()
  await page.evaluate(async () => {
    const frame = document.createElement("iframe")
    frame.popover = "manual"
    frame.srcdoc = "<input id=f>"
    const loaded = new Promise((resolve) => (frame.onload = resolve))
    document.body.append(frame)
    await loaded
    frame.showPopover()
    await new Promise((resolve) => setTimeout(resolve, 50))
    document.querySelector("[data-dialog-portal] input").focus()
    frame.contentDocument.getElementById("f").focus()
  })
  await page.waitForTimeout(50)
  await page.keyboard.type("test")
  const typed = await page.evaluate(() => ({
    frame: document.querySelector("iframe").contentDocument.getElementById("f")
      .value,
    dialog: document.querySelector("[data-dialog-portal] input").value
  }))
  expect(
    typed.frame === "" && typed.dialog === "test",
    "Keys typed after an iframe above a modal takes focus stay in the dialog",
    typed
  )

  // A mode switch adds or drops the blocker ahead of the popup, which stays
  // the element it was, with what was typed into it.
  await page.goto(url + "dialog.html?trapFocus")
  await page.locator("[data-dialog-portal] input").waitFor()
  await page.keyboard.type("typed")
  await page.evaluate(() => {
    globalThis.popup = document.querySelector("[role=dialog]")
    globalThis.field = popup.querySelector("input")
  })
  for (const blocked of [true, false]) {
    await page.evaluate(() =>
      document.querySelector("[role=dialog] button").click()
    )
    await page.waitForFunction(
      (blocked) =>
        (document.querySelector("[data-dialog-blocker]") !== null) === blocked,
      blocked,
      { timeout: 2000 }
    ).catch(() => undefined)
    const kept = await page.evaluate(() => {
      const now = document.querySelector("[role=dialog]")
      return {
        popup: now === popup,
        field: now.querySelector("input") === field,
        value: now.querySelector("input").value,
        focused: document.activeElement === field,
        // What a press beside the popup lands on.
        outside: document.elementFromPoint(400, 300).getAttributeNames()
      }
    })
    expect(
      kept.popup && kept.field && kept.value === "typed" && kept.focused &&
        kept.outside.includes("data-dialog-blocker") === blocked,
      "A switch to modal: " + (blocked ? "true" : "\"trap-focus\"") +
        " keeps the open popup and its field",
      kept
    )
  }

  // A closed root hides where an event came from, so these need its own tree.
  // A modal's page is inert, so the layer above can only take focus with
  // trap-focus.
  const aboveInClosedRoot = async () => {
    await page.goto(url + "dialog.html?shadow=closed&trapFocus")
    await page.waitForFunction(() =>
      shadow.querySelector("[data-dialog-portal] input") !== null
    )
    await page.evaluate(() => {
      const above = shadow.appendChild(document.createElement("button"))
      above.popover = "manual"
      above.showPopover()
      above.focus()
    })
  }
  const open = () =>
    page.evaluate(() => shadow.querySelector("[data-dialog-portal]") !== null)

  // A keydown sent while Escape bubbles leaves Escape handled once.
  await aboveInClosedRoot()
  await page.evaluate(() => {
    const above = shadow.querySelector("button[popover]")
    document.getElementById("root").addEventListener("keydown", () => {
      above.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "x",
          bubbles: true,
          composed: true
        })
      )
    }, { once: true })
  })
  await page.keyboard.press("Escape")
  await page.waitForTimeout(100)
  expect(
    await open(),
    "Escape on a layer above a dialog in a closed root keeps it open",
    false
  )

  // An Escape stopped at the host, then sent again from the host itself.
  await aboveInClosedRoot()
  await page.evaluate(() => {
    const host = document.getElementById("root")
    host.addEventListener("keydown", (event) => event.stopPropagation(), {
      once: true
    })
    const escape = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      composed: true,
      cancelable: true
    })
    shadow.querySelector("button[popover]").dispatchEvent(escape)
    host.dispatchEvent(escape)
  })
  await page.waitForTimeout(100)
  expect(
    !(await open()),
    "Escape sent again from a closed root's host closes the dialog",
    true
  )
}, { root: import.meta.dirname })
