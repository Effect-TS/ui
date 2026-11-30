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

  for (const query of ["", "?shadow"]) {
    await page.goto(url + "dialog.html" + query)
    await page.locator("[data-dialog-portal] input").focus()
    await page.evaluate(() => (document.getElementById("root").tabIndex = -1))
    await page.mouse.move(400, 300)
    await page.mouse.down()
    const held = await page.evaluate(() =>
      (shadow ?? document).activeElement?.localName ?? null
    )
    await page.mouse.up()
    await page.waitForTimeout(100)
    const open = await page.locator("[data-dialog-portal]").count()
    expect(
      held === "input" && open === 0,
      "A press outside a modal dialog's popup leaves focus in it, then closes it" +
        query,
      { held, open }
    )
  }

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

  // A modal takes focus back from its host, so this needs trap-focus.
  await page.goto(url + "dialog.html?shadow&trapFocus")
  await page.locator("[data-dialog-portal] input").waitFor()
  const onHost = await page.evaluate(() => {
    const host = document.getElementById("root")
    host.tabIndex = 0
    host.focus()
    return host.shadowRoot.activeElement === null
  })
  await page.keyboard.press("Escape")
  await page.waitForTimeout(100)
  const openAfterEscape = await page.locator("[data-dialog-portal]").count()
  expect(
    onHost && openAfterEscape === 0,
    "Escape closes a trap-focus dialog while its shadow host has focus",
    { onHost, openAfterEscape }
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

  // The same from an iframe in the popup, a move the dialog's document gets no
  // event for. It hears of the move from the popup iframe's document, or
  // checks each frame when that document is another origin's.
  for (
    const [origin, source, wait] of [
      ["its origin", { srcdoc: "<input>" }, 0],
      ["another origin", { src: "data:text/html,<input>" }, 50]
    ]
  ) {
    await page.goto(url + "dialog.html")
    const field = page.locator("[data-dialog-portal] input")
    await field.waitFor()
    await page.evaluate(async (source) => {
      const add = (parent) =>
        new Promise((resolve) => {
          const frame = Object.assign(document.createElement("iframe"), source)
          frame.onload = () => resolve(frame)
          parent.append(frame)
        })
      // In a shadow root, as a component in the popup would hold it.
      const host = document.createElement("div")
      document.querySelector("[data-dialog-portal] input").after(host)
      await add(host.attachShadow({ mode: "open" }))
      const above = await add(document.body)
      above.popover = "manual"
      above.showPopover()
    }, source)
    const inside = page.frameLocator("[data-dialog-portal] iframe")
      .locator("input")
    const above = page.frameLocator("body > iframe").locator("input")
    await inside.evaluate((input) => input.focus())
    await page.keyboard.type("in")
    await above.evaluate((input) => input.focus())
    await page.waitForTimeout(wait)
    await page.keyboard.type("test")
    const moved = {
      inside: await inside.inputValue(),
      above: await above.inputValue(),
      dialog: await field.inputValue()
    }
    expect(
      moved.inside === "in" && moved.above === "" && moved.dialog === "test",
      "Keys typed after focus moves from the popup's iframe to an iframe of " +
        origin + " above a modal stay in the dialog",
      moved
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
