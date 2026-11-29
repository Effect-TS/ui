import { run } from "./run.mts"

await run("modal", async ({ browser, expect, failures, url }) => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
  page.on("pageerror", (error) => failures.push("page error " + String(error)))
  await page.goto(url + "modal.html")
  await page.waitForSelector("body[data-ready]", { state: "attached" })
  await page.waitForSelector("dialog:popover-open", { state: "attached" })
  // A pressed popovertarget opens a popover above both inspectors.
  await page.getByRole("button", { name: "Menu" }).click()
  await page.waitForSelector("#menu:popover-open", { state: "attached" })

  // Press the launcher's centre, so whatever is on top there takes the click.
  const frame = page.frameLocator("iframe[data-effect-ui-devtools]").last()
  const launcher = frame.getByRole("button", {
    name: "Open the Effect UI inspector"
  })
  const box = await launcher.boundingBox()
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await frame.getByRole("dialog", { name: "Effect UI inspector" })
    .waitFor({ timeout: 5_000 })
  const dialogOpen = await page.evaluate(() =>
    document.querySelector("dialog")?.matches(":popover-open") ?? false
  )
  expect(
    dialogOpen,
    "pressing the launcher doesn't close the kit dialog",
    dialogOpen
  )
})
