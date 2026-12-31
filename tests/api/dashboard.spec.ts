import { test, expect, type APIRequestContext } from "@playwright/test"
import { ADMIN, initialise, signedIn } from "../support/auth"

/**
 * The dashboard's donut reads `assets_by_status` (DashboardStats in src/types). The route once
 * sent the same rows as `status_breakdown`, so the chart said "No data" on every install.
 */
let admin: APIRequestContext

test.beforeAll(async ({ baseURL }) => {
  await initialise(baseURL!)
  admin = await signedIn(baseURL!, ADMIN)
})

test.afterAll(async () => {
  await admin?.dispose()
})

test("dashboard stats carry the status breakdown the donut chart reads", async () => {
  const res = await admin.get("/api/reports/dashboard")
  expect(res.ok()).toBeTruthy()
  const body = await res.json()
  expect(Array.isArray(body.assets_by_status)).toBeTruthy()
  for (const row of body.assets_by_status) {
    expect(typeof row.status).toBe("string")
    expect(typeof row.count).toBe("number")
  }
  const counted = body.assets_by_status.reduce((sum: number, row: { count: number }) => sum + row.count, 0)
  expect(counted).toBe(body.total_assets)
})
