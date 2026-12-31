import { test, expect } from "@playwright/test"
import { ADMIN, initialise, signedIn } from "../support/auth"

test.beforeAll(async ({ baseURL }) => {
  await initialise(baseURL!)
})

test.describe("POST /api/auth/login", () => {
  test("rejects a request with no credentials", async ({ request }) => {
    const res = await request.post("/api/auth/login", { data: {} })
    expect(res.status()).toBe(400)
    expect(await res.json()).toMatchObject({ detail: "Email and password required" })
  })

  test("rejects a wrong password without revealing whether the account exists", async ({ request }) => {
    const res = await request.post("/api/auth/login", {
      data: { email: ADMIN.email, password: "not-the-password" },
    })
    expect(res.status()).toBe(401)
    // Same wording as an unknown address: the message must not become an account oracle.
    const unknown = await request.post("/api/auth/login", {
      data: { email: "nobody@company.com", password: "whatever" },
    })
    expect(unknown.status()).toBe(401)
    expect((await res.json()).detail).toBe((await unknown.json()).detail)
  })

  test("returns a bearer token and sets an httpOnly session cookie", async ({ request }) => {
    const res = await request.post("/api/auth/login", {
      data: { email: ADMIN.email, password: ADMIN.password },
    })
    expect(res.ok()).toBeTruthy()

    const body = await res.json()
    expect(body).toMatchObject({ token_type: "bearer", role: ADMIN.role })
    expect(body.access_token).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/) // three JWT segments

    const setCookie = res.headers()["set-cookie"] ?? ""
    expect(setCookie).toContain("token=")
    // httpOnly is what keeps the session out of reach of page scripts.
    expect(setCookie.toLowerCase()).toContain("httponly")
  })
})

test.describe("GET /api/auth/me", () => {
  test("is 401 without a session", async ({ request }) => {
    const res = await request.get("/api/auth/me")
    expect(res.status()).toBe(401)
    expect(await res.json()).toMatchObject({ detail: "Not authenticated" })
  })

  test("returns the signed-in user", async ({ baseURL }) => {
    const ctx = await signedIn(baseURL!, ADMIN)
    const res = await ctx.get("/api/auth/me")
    expect(res.ok()).toBeTruthy()
    expect(await res.json()).toMatchObject({ email: ADMIN.email, role: ADMIN.role })
    await ctx.dispose()
  })
})
