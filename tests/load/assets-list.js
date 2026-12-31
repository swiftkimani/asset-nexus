// Load profile for the asset register — the read path every signed-in user hits first.
//
//   k6 run tests/load/assets-list.js
//   BASE_URL=https://asset.benardkimani.co.ke k6 run tests/load/assets-list.js
//
// Thresholds are the point of the script: it fails the run rather than printing numbers a
// human has to interpret, so it can gate a release in CI.
import http from "k6/http"
import { check, sleep } from "k6"
import { Trend, Rate } from "k6/metrics"

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:3100"
const EMAIL = __ENV.E2E_EMAIL || "admin@company.com"
const PASSWORD = __ENV.E2E_PASSWORD || "Admin@123"

const listDuration = new Trend("assets_list_duration", true)
const listFailures = new Rate("assets_list_failed")

export const options = {
  scenarios: {
    steady: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 25 },  // ramp
        { duration: "1m", target: 25 },   // hold
        { duration: "20s", target: 0 },   // drain
      ],
      gracefulRampDown: "10s",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],                 // under 1% errors
    assets_list_failed: ["rate<0.01"],
    "http_req_duration{expected_response:true}": ["p(95)<800", "p(99)<1500"],
    assets_list_duration: ["p(95)<800"],
  },
}

export function setup() {
  const res = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({ email: EMAIL, password: PASSWORD }),
    { headers: { "Content-Type": "application/json" } },
  )
  check(res, { "setup: login succeeded": (r) => r.status === 200 })
  // The API authenticates by httpOnly cookie, so carry the Set-Cookie value forward.
  const cookie = res.cookies.token && res.cookies.token[0]
  if (!cookie) throw new Error(`setup: no session cookie returned (status ${res.status})`)
  return { token: cookie.value }
}

export default function (data) {
  const params = {
    headers: { Cookie: `token=${data.token}` },
    tags: { endpoint: "assets_list" },
  }
  const res = http.get(`${BASE_URL}/api/assets?limit=50`, params)

  listDuration.add(res.timings.duration)
  const ok = check(res, {
    "status is 200": (r) => r.status === 200,
    "body carries a data array": (r) => {
      try { return Array.isArray(r.json("data")) } catch { return false }
    },
  })
  listFailures.add(!ok)

  sleep(1)
}
