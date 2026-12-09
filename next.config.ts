import type { NextConfig } from "next";

const nextConfig: NextConfig = {
	// Share images (calendar) read brand fonts + SVGs from disk.
	outputFileTracingIncludes: {
		"/calendar/share/image": ["./assets/fonts/*", "./public/brand/*.svg"],
	},
	experimental: {
		serverActions: {
			// The Planning Center import preview sends the whole file's rows
			// (up to 5,000 people, ~2 MB) in one call. Photos stay < 1 MB.
			bodySizeLimit: "4mb",
		},
	},
};

export default nextConfig;
