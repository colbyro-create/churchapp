import type { NextConfig } from "next";

const nextConfig: NextConfig = {
	// Present moved out of Services into its own section (docs/07 § 128).
	async redirects() {
		return [
			...["songs", "media", "looks", "backdrops"].map((p) => ({
				source: `/services/${p}/:rest*`,
				destination: `/slides/${p}/:rest*`,
				permanent: false,
			})),
			{
				source: "/services/:id/slides/:item/notes",
				destination: "/slides/plans/:id/:item/notes",
				permanent: false,
			},
			{
				source: "/services/:id/slides",
				destination: "/slides/plans/:id",
				permanent: false,
			},
		];
	},
	// Share images (calendar) read brand fonts + SVGs from disk.
	outputFileTracingIncludes: {
		"/calendar/share/image": ["./assets/fonts/*", "./public/brand/*.svg"],
	},
	experimental: {
		// Keep pages visited in the last 30 seconds ready in the browser, so
		// going back and forth between sections is instant (docs/07 § 134).
		// Saving anything still refreshes the page it changes.
		staleTimes: { dynamic: 30, static: 180 },
		serverActions: {
			// The Planning Center import preview sends the whole file's rows
			// (up to 5,000 people, ~2 MB) in one call. Photos stay < 1 MB.
			bodySizeLimit: "4mb",
		},
	},
};

export default nextConfig;
