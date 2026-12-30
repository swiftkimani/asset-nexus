// Drops the throwaway test database so every run starts from the same state.
// Runs before Playwright boots the server — never while a connection is open, because
// unlinking a SQLite file out from under a live handle leaves writes going to a dead inode.
import { rmSync, mkdirSync } from "node:fs"

rmSync(new URL("../../.e2e", import.meta.url), { recursive: true, force: true })
mkdirSync(new URL("../../.e2e", import.meta.url), { recursive: true })
console.log("test database reset")
