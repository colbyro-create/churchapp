// Playwright config — one chromium project, one smoke test for the MVP loop.
//
// The e2e suite runs against the `churchapp_test` DB (the same one the
// integration tests use). Playwright boots its own `next dev` on port 3001
// so it doesn't collide with a dev server the user may already have on 3000.
// Because `pnpm test:e2e` loads `.env.test.local` via dotenv, the child
// server inherits DATABASE_URL pointing at the test DB.
//
// globalSetup truncates + reseeds the test DB before every run so the
// smoke test starts from a known state.

import { defineConfig, devices } from "@playwright/test";

const PORT = 3001;

export default defineConfig({
	testDir: "./e2e",
	timeout: 30_000,
	fullyParallel: false,
	workers: 1,
	reporter: process.env.CI ? "github" : "list",
	globalSetup: "./e2e/global-setup.ts",

	use: {
		baseURL: `http://localhost:${PORT}`,
		trace: "retain-on-failure",
		screenshot: "only-on-failure",
	},

	projects: [
		{
			name: "chromium",
			use: { ...devices["Desktop Chrome"] },
		},
	],

	webServer: {
		// `pnpm exec next dev -p 3001` runs the local Next server on an
		// alternate port; env vars are inherited from the Playwright process
		// (including DATABASE_URL loaded via dotenv).
		command: `pnpm exec next dev -p ${PORT}`,
		url: `http://localhost:${PORT}`,
		// Refuse to reuse a stray dev server; we want this one tied to the
		// test DB via the inherited env.
		reuseExistingServer: false,
		timeout: 120_000,
	},
});
