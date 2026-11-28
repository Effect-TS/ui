import { run } from "./run.mts"

const scene = (page) =>
  page.evaluate(() => {
    const live = document.getElementById("root")
    const copy = live.nextElementSibling?.shadowRoot
      ? live.nextElementSibling
      : null
    const describe = (root) =>
      root === null ? null : {
        count: root.querySelector("main > button").textContent,
        dialog: (({ open, matches }) => ({
          open,
          modal: matches.call(root.querySelector("dialog"), ":modal"),
          popover: matches.call(root.querySelector("dialog"), ":popover-open")
        }))(root.querySelector("dialog")),
        menu: root.querySelector("[popover]:not(dialog)").matches(
          ":popover-open"
        )
      }
    const frame = document.querySelector("iframe[data-effect-ui-devtools]")
    const panel = frame.getBoundingClientRect()
    const dialog = (copy ?? live).querySelector("dialog")
      .getBoundingClientRect()
    const x = Math.max(panel.left, dialog.left) + 4
    const y = Math.max(panel.top, dialog.top) + 4
    const hit = document.elementFromPoint(x, y)
    // The element the pointer hits inside a box, away from the panel, and its cursor.
    const cursor = (element) => {
      const box = element.getBoundingClientRect()
      const at = [
        [box.left + 4, box.top + 4],
        [box.right - 4, box.top + 4],
        [box.left + 4, box.bottom - 4]
      ].find(([x, y]) =>
        element === frame || x < panel.left || x > panel.right ||
        y < panel.top || y > panel.bottom
      )
      let hit = at && document.elementFromPoint(...at)
      if (!hit) return null
      if (hit === copy) hit = copy.shadowRoot.elementFromPoint(...at)
      return (hit === frame
        ? "frame"
        : hit === copy
        ? "copy"
        : hit.popover
        ? "cover"
        : hit.localName) + " " + getComputedStyle(hit).cursor
    }
    const shown = copy ?? live
    return {
      cursors: [
        cursor(shown.querySelector("main > button")),
        cursor(shown.querySelector("dialog")),
        cursor(shown.querySelector("[popover]:not(dialog)")),
        cursor(frame)
      ],
      covers: copy?.shadowRoot.querySelectorAll("[popover]").length ?? 0,
      styles: [
        document.documentElement.getAttribute("style"),
        document.body.getAttribute("style"),
        live.style.cursor
      ],
      frameCursors: Array.from(
        frame.contentDocument.querySelectorAll("button"),
        (button) => getComputedStyle(button).cursor
      ),
      panelOnTop: x > Math.min(panel.right, dialog.right) ||
        y > Math.min(panel.bottom, dialog.bottom) ||
        hit === frame,
      frameInTopLayer: frame.matches(":popover-open"),
      liveShown: getComputedStyle(live).display !== "none",
      live: describe(live),
      copy: describe(copy),
      inert: document.querySelectorAll("[inert]").length +
        (copy?.shadowRoot.querySelectorAll("[inert]").length ?? 0),
      blocked: document.querySelector(":modal") !== null
    }
  })

await run("pause", async ({ browser, expect, failures, url }) => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
  page.on("pageerror", (error) => failures.push("page error " + String(error)))
  await page.goto(url + "pause.html")
  await page.waitForSelector("body[data-ready]", { state: "attached" })

  await page.getByRole("button", { name: "Count 0" }).click()
  await page.getByRole("button", { name: "Open menu" }).click()
  await page.getByRole("button", { name: "Open dialog" }).click()
  await page.getByRole("dialog", { name: "Settings" }).waitFor()
  await page.getByRole("button", { name: "Close dialog" }).click()
  await page.getByRole("button", { name: "Count 1" }).click()
  await page.getByRole("button", { name: "Count 2" }).waitFor()

  const frame = page.frameLocator("iframe[data-effect-ui-devtools]")
  await frame.getByRole("button", { name: "Open the Effect UI inspector" })
    .click()
  await frame.getByRole("dialog", { name: "Effect UI inspector" }).waitFor()
  await frame.locator(".row-button", { hasText: "ClickedCount" }).last().click()
  const travel = frame.getByRole("button", { name: "Time travel", exact: true })
  const tooltip = await travel.getAttribute("title")
  expect(
    tooltip === "Open the time travel slider at this entry",
    "the Time travel toggle has its tooltip",
    tooltip
  )
  const before = await scene(page)
  await travel.click({ timeout: 5_000 })
  await frame.getByRole("button", { name: "Resume the live page" }).waitFor()
  await frame.locator(".row-button", { hasText: "ClickedOpenDialog" }).first()
    .click()
  await page.waitForTimeout(150)

  const paused = await scene(page)
  expect(
    !paused.liveShown && paused.copy?.count === "Count 1",
    "the copy shows the entry while live is hidden",
    paused
  )
  expect(
    paused.copy?.dialog.popover === true && !paused.copy.dialog.modal,
    "the copy's modal dialog shows as a manual popover, not as a modal",
    paused.copy
  )
  expect(paused.copy?.menu === true, "the copy's popover shows", paused.copy)
  expect(
    !paused.blocked && paused.inert === 1,
    "nothing is a modal and only the copy's content is inert",
    paused
  )
  expect(
    paused.frameInTopLayer && paused.panelOnTop,
    "the panel stays above the copy's dialog",
    paused
  )
  expect(
    paused.cursors[0] === "copy not-allowed" &&
      paused.cursors[3].startsWith("frame ") &&
      !paused.frameCursors.includes("not-allowed") && paused.covers === 2,
    "while paused the copy shows not-allowed, with a cover per open popover, and the panel keeps its cursors",
    paused
  )

  await frame.getByRole("button", { name: "Close the inspector" }).click()
  await frame.getByRole("button", { name: "Open the Effect UI inspector" })
    .waitFor()
  const collapsed = await scene(page)
  expect(
    JSON.stringify(collapsed.cursors.slice(0, 3)) ===
        JSON.stringify([
          "copy not-allowed",
          "cover not-allowed",
          "cover not-allowed"
        ]) &&
      collapsed.cursors[3].startsWith("frame ") &&
      !collapsed.frameCursors.includes("not-allowed"),
    "with the panel closed, the copy, its dialog and its menu show not-allowed and the launcher keeps its cursors",
    collapsed
  )
  const badge = await frame.locator(".launch .paused-label").textContent()
  expect(
    /^Paused at #\d+$/.test(badge ?? ""),
    "the closed launcher shows Paused",
    badge
  )
  expect(
    (await scene(page)).copy !== null,
    "closing the panel keeps the page paused",
    null
  )

  await frame.locator(".launch").getByRole("button", {
    name: "Resume the live page"
  }).click({ timeout: 5_000 })
  await page.waitForTimeout(100)
  expect(
    (await frame.locator(".launch .paused").count()) === 0,
    "Resume clears the launcher's badge",
    null
  )
  const resumed = await scene(page)
  expect(
    resumed.covers === 0 &&
      JSON.stringify(resumed.styles) === JSON.stringify(before.styles) &&
      resumed.cursors[0] === "button default",
    "Resume leaves no cover or cursor style behind",
    { resumed, before: before.styles }
  )
  expect(
    resumed.copy === null && resumed.inert === 0 && resumed.liveShown,
    "Resume restores the live root",
    resumed
  )
  expect(
    !resumed.frameInTopLayer,
    "Resume takes the panel out of the top layer",
    resumed
  )

  await page.getByRole("button", { name: "Count 2" }).click({ timeout: 5_000 })
  await page.getByRole("button", { name: "Count 3" }).waitFor({
    timeout: 5_000
  })
  await page.getByRole("button", { name: "Open menu" }).click({
    timeout: 5_000
  })
  await page.getByRole("button", { name: "Open dialog" }).click({
    timeout: 5_000
  })
  await page.getByRole("dialog", { name: "Settings" }).waitFor({
    timeout: 5_000
  })
  const live = await scene(page)
  expect(
    live.live.dialog.modal === true,
    "the live dialog opens as a modal again",
    live
  )
})
