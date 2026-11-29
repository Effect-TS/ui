import { webkit } from "playwright"
import { run } from "../../../ui-devtools/test/browser/run.mts"

// `WEBKIT` points at a WebKit build, as the runner's `CHROMIUM` does.
await run("menu", async ({ browser, expect, failures, url }) => {
  const safari = await webkit.launch({ executablePath: process.env.WEBKIT })
  try {
    for (const engine of [browser, safari]) {
      for (const trigger of ["menu", "combobox"]) {
        const name = engine.browserType().name() + " " + trigger
        const page = await engine.newPage({
          viewport: { width: 800, height: 600 }
        })
        page.on(
          "pageerror",
          (error) => failures.push("page error " + String(error))
        )
        await page.goto(url + "menu.html")
        // The press's default action takes focus back out of the popup: to the
        // trigger until the next frame, or to the body for good in Safari.
        await page.evaluate(() =>
          addEventListener("focusout", (event) => {
            const to = event.relatedTarget ?? document.body
            if (!to.closest(".popup")) globalThis.left = to.localName
          })
        )
        // A real mouse click runs the browser's default mousedown focus, which
        // a dispatched event skips.
        await page.locator("#" + trigger).click()
        const left = await page.evaluate(() => globalThis.left ?? null)
        expect(
          left === null,
          name + ": a mouse open keeps focus in the popup",
          left
        )
        await page.keyboard.press("ArrowDown")
        await page.waitForTimeout(100)
        const [highlighted = null] = await page.locator(
          ".popup [data-highlighted]"
        ).allTextContents()
        expect(
          highlighted === "Apple",
          name + ": ArrowDown in a mouse-opened popup highlights Apple",
          highlighted
        )
        await page.close()
      }
    }
  } finally {
    await safari.close()
  }

  // A parent that keeps the popup closed gets the trigger focused by the click.
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } })
  await page.goto(url + "menu.html?decline")
  for (const trigger of ["menu", "combobox"]) {
    await page.locator("#" + trigger).click()
    const focused = await page.evaluate(() => document.activeElement.id)
    expect(
      focused === trigger,
      trigger + ": a declined mouse open focuses the trigger",
      focused
    )
  }
}, { root: import.meta.dirname })
