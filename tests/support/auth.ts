import { request as playwrightRequest, type APIRequestContext } from "@playwright/test"

// The seed in src/lib/seed.ts creates these on first boot. They are test fixtures for a
// disposable local database, not credentials for anything that exists outside this suite.
export const ADMIN = { email: "admin@company.com", password: "Admin@123", role: "admin" }
export const VIEWER = { email: "ceo@company.com", password: "Viewer@123", role: "viewer" }

/**
 * A request context carrying a signed-in session.
 *
 * Login sets an httpOnly `token` cookie, so the context — not a bearer header — is what
 * authenticates every later call, which is exactly how the browser does it.
 */
export async function signedIn(
  baseURL: string,
  who: { email: string; password: string },
): Promise<APIRequestContext> {
  const ctx = await playwrightRequest.newContext({ baseURL })
  const res = await ctx.post("/api/auth/login", { data: { email: who.email, password: who.password } })
  if (!res.ok()) throw new Error(`fixture login failed for ${who.email}: ${res.status()} ${await res.text()}`)
  return ctx
}

/** Creates the schema and seeds the default users; safe to call repeatedly. */
export async function initialise(baseURL: string): Promise<void> {
  const ctx = await playwrightRequest.newContext({ baseURL })
  const res = await ctx.post("/api/init")
  if (!res.ok()) throw new Error(`/api/init failed: ${res.status()}`)
  await ctx.dispose()
}
