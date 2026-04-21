// Vitest setup — runs before every test file.
//
// `import "server-only"` is a runtime tripwire designed for React Server
// Components: the package throws on import in client bundles, which is how
// Next.js flags accidental client-side imports of server code. In Node/
// vitest there's no such distinction, so we stub it out. Server-only
// enforcement is still in effect in actual Next builds (unchanged).

import { vi } from "vitest";

vi.mock("server-only", () => ({}));
