import { test, expect } from "@playwright/test"
import { ADMIN, VIEWER, initialise } from "../support/auth"

test.beforeAll(async ({ baseURL }) => {
  await initialise(baseURL!)
})

test.beforeEach(async ({ page }) => {
  await page.goto("/")
})

test("the sign-in page renders", async ({ page }) => {
  // "Asset Nexus" is a CardTitle, which renders a <div> — matched by text, not by heading role.
  // Whether that is correct is the subject of the next test.
  await expect(page.getByText("Asset Nexus", { exact: true })).toBeVisible()
  await expect(page.getByText("Sign in to your account")).toBeVisible()
  await expect(page.getByLabel("Email")).toBeVisible()
  await expect(page.getByLabel("Password")).toBeVisible()
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled()
})

// DEFECT, open: the sign-in page exposes no heading at all. Its visible title is a CardTitle,
// and src/components/ui/card.tsx renders that as a <div class="font-semibold …">. A screen
// reader therefore gets no document structure for the page a visitor lands on first — the
// heading-order check in WCAG 1.3.1 has nothing to work with.
//
// The dashboard does this correctly with a real <h1>, so the fix is one element, not a pattern
// change. See tests/README.md, "Defects found".
test("the sign-in page exposes a heading to assistive technology", async ({ page }) => {
  test.fail()
  // Short timeout: this one is known-failing, so it should not cost the suite 10 seconds.
  await expect(page.getByRole("heading")).not.toHaveCount(0, { timeout: 2000 })
})

test("a wrong password is reported and keeps the user on the sign-in page", async ({ page }) => {
  // The form ships prefilled with the demo admin, so clear it rather than typing over it.
  await page.getByLabel("Email").fill(ADMIN.email)
  await page.getByLabel("Password").fill("not-the-password")
  await page.getByRole("button", { name: "Sign in" }).click()

  await expect(page.getByText("Invalid email or password")).toBeVisible()
  await expect(page).toHaveURL("/")
})

test("an admin signs in and lands on the dashboard", async ({ page }) => {
  await page.getByLabel("Email").fill(ADMIN.email)
  await page.getByLabel("Password").fill(ADMIN.password)
  await page.getByRole("button", { name: "Sign in" }).click()

  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible()
})

test("the session survives a reload", async ({ page }) => {
  await page.getByLabel("Email").fill(VIEWER.email)
  await page.getByLabel("Password").fill(VIEWER.password)
  await page.getByRole("button", { name: "Sign in" }).click()
  await expect(page).toHaveURL(/\/dashboard$/)

  await page.reload()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible()
})

test("an unauthenticated visitor cannot open the dashboard directly", async ({ page, context }) => {
  await context.clearCookies()
  await page.goto("/dashboard")
  // Either bounced to sign-in, or the dashboard refuses to render its heading.
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeHidden()
})
