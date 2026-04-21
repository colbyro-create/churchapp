// Vitest config.
//
// Phase 2 is all pure-Node tests (permission matrix). Later phases will add
// a jsdom / happy-dom environment for component tests when we actually need
// to render React — keep this lean until then.

import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		// Vite 7+ resolves tsconfig `paths` natively, so `@/*` works in tests
		// without an additional plugin.
		tsconfigPaths: true,
	},
	test: {
		environment: "node",
		include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
		setupFiles: ["./vitest.setup.ts"],
		// Each test file gets a fresh module graph; prevents state leaking.
		isolate: true,
	},
});
