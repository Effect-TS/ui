import { run } from "../../../ui-devtools/test/browser/run.mts"

await run("menu", async ({ browser, expect, failures, url }) => {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } })
  page.on("pageerror", (error) => failures.push("page error " + String(error)))

  for (const trigger of ["menu", "combobox"]) {
    await page.goto(url + "menu.html")
    // The press's default action takes focus out of the popup, if only until
    // the next frame, so record where focus left it for.
    await page.evaluate(() =>
      addEventListener("focusout", (event) => {
        const to = event.relatedTarget ?? document.body
        if (!to.closest(".popup")) globalThis.left ??= to.localName
      })
    )
    // A real mouse click runs the browser's default mousedown focus, which a
    // dispatched event skips.
    await page.locator("#" + trigger).click()
    const left = await page.evaluate(() =>
      globalThis.left ??
        (document.activeElement.closest(".popup") ? null : "outside")
    )
    expect(
      left === null,
      trigger + ": a mouse open keeps focus in the popup",
      left
    )
  }

  // A parent that keeps the popup closed gets the trigger focused by the click.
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
