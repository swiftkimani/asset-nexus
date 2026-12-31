import { test, expect, type APIRequestContext } from "@playwright/test"
import { ADMIN, VIEWER, initialise, signedIn } from "../support/auth"

/**
 * The permission matrix for /api/assets, asserted rather than assumed.
 *
 *                      anonymous   viewer   admin
 *   GET  /api/assets      403        200      200
 *   POST /api/assets      403        403      201/200
 *
 * Anonymous is 403 and not 401 because the route runs requireRole() before it looks at the
 * session. That is the contract as built, so that is what the test pins.
 */
let admin: APIRequestContext
let viewer: APIRequestContext

test.beforeAll(async ({ baseURL }) => {
  await initialise(baseURL!)
  admin = await signedIn(baseURL!, ADMIN)
  viewer = await signedIn(baseURL!, VIEWER)
})

test.afterAll(async () => {
  await admin?.dispose()
  await viewer?.dispose()
})

test("anonymous callers cannot read the asset register", async ({ request }) => {
  const res = await request.get("/api/assets")
  expect(res.status()).toBe(403)
  expect(await res.json()).toMatchObject({ detail: "Forbidden" })
})

test("a viewer can read the asset register", async () => {
  const res = await viewer.get("/api/assets")
  expect(res.ok()).toBeTruthy()
  const body = await res.json()
  expect(Array.isArray(body.data)).toBeTruthy()
  expect(typeof body.total).toBe("number")
})

test("a viewer cannot create an asset", async () => {
  const res = await viewer.post("/api/assets", {
    data: { asset_name: "Viewer should not be able to file this", status: "Available" },
  })
  expect(res.status()).toBe(403)
  expect(await res.json()).toMatchObject({ detail: "Forbidden" })
})

test("an admin can create an asset and read it back", async () => {
  const unique = `E2E-${Date.now()}`
  const name = `E2E Test Laptop ${unique}`
  const created = await admin.post("/api/assets", {
    data: {
      asset_unique_id: unique,
      asset_name: name,
      category: "Laptop",
      status: "Available",
      asset_location: "Nairobi HQ",
    },
  })
  expect(created.status(), `create failed: ${await created.text()}`).toBe(201)

  const body = await created.json()
  expect(body.asset_name).toBe(name)
  expect(body.category).toBe("Laptop")
  expect(body.asset_id).toMatch(/^AST/) // display id generated server-side

  const found = await admin.get(`/api/assets?search=${encodeURIComponent(unique)}`)
  expect(found.ok()).toBeTruthy()
  const list = await found.json()
  expect(list.total).toBeGreaterThan(0)
  expect(list.data.some((a: { asset_name: string }) => a.asset_name === name)).toBeTruthy()
})

test("a duplicate asset_unique_id is refused", async () => {
  const unique = `E2E-DUP-${Date.now()}`
  const payload = { asset_unique_id: unique, asset_name: "First", category: "Laptop" }

  expect((await admin.post("/api/assets", { data: payload })).status()).toBe(201)

  const second = await admin.post("/api/assets", { data: { ...payload, asset_name: "Second" } })
  expect(second.status()).toBe(400)
  expect(await second.json()).toMatchObject({ detail: "Asset unique ID already exists" })
})

// DEFECT, open: a create with a required field missing should be a 400 naming the field.
// The route validates that asset_unique_id is *unique* but never that it is *present*, so the
// NOT NULL constraint raises inside the try and the generic catch turns it into
// 500 "Failed to create asset". A caller cannot tell a bad request from a broken server.
//
// test.fail() keeps this honest: the suite stays green while the defect is open, and the moment
// someone adds the validation this test passes unexpectedly and CI goes red, which is the signal
// to delete this annotation. See tests/README.md, "Defects found".
test("a create with no asset_unique_id is a client error, not a server error", async () => {
  test.fail() // scoped to this test only — at file level it would mark the whole suite
  const res = await admin.post("/api/assets", { data: { asset_name: "No unique id supplied" } })
  expect(res.status()).toBe(400)
})

test("the page size is capped at 200 however large a limit is asked for", async () => {
  // The route does Math.min(limit, 200). Without a boundary test, a later refactor can drop
  // the cap and turn one request into a full-table read.
  const res = await admin.get("/api/assets?limit=5000")
  expect(res.ok()).toBeTruthy()
  const body = await res.json()
  expect(body.data.length).toBeLessThanOrEqual(200)
})

test("a deleted-asset filter never leaks soft-deleted rows", async () => {
  const res = await admin.get("/api/assets?limit=200")
  const body = await res.json()
  for (const asset of body.data) {
    expect(asset.is_deleted).toBeFalsy()
  }
})
