// GET /icons/<app>-<size>.png — home-screen icons for the two installable
// apps (docs/07 § 2 brand rules):
//   leaders-*  Deep Water HC mark on Coral (pastor's pick, Dec 10 2026)
//   my-*       white HC mark on Teal (so the two apps are easy to tell apart)
// Public (static files skip the sign-in gate); drawn from our own mark.

import { ImageResponse } from "next/og";
import { HC_PATH } from "@/components/brand/hc-mark";
import { ICON_SIZES, parseIconFile } from "@/lib/pwa";

export const dynamic = "force-static";

export function generateStaticParams() {
	return (["leaders", "my"] as const).flatMap((app) =>
		ICON_SIZES.map((size) => ({ file: `${app}-${size}.png` })),
	);
}

const LOOK = {
	leaders: { bg: "#F26B4F", mark: "#0B2E36" },
	my: { bg: "#0197B2", mark: "#FFFFFF" },
} as const;

export async function GET(
	_req: Request,
	{ params }: { params: Promise<{ file: string }> },
) {
	const parsed = parseIconFile((await params).file);
	if (!parsed) return new Response("Not found", { status: 404 });
	const { app, size } = parsed;
	const look = LOOK[app];
	// Leave a generous margin so "maskable" crops never clip the mark.
	const markWidth = Math.round(size * 0.62);
	const markHeight = Math.round((markWidth * 277) / 472);
	return new ImageResponse(
		<div
			style={{
				width: "100%",
				height: "100%",
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				background: look.bg,
			}}
		>
			<svg
				width={markWidth}
				height={markHeight}
				viewBox="0 0 472 277"
				aria-hidden="true"
			>
				<path fill={look.mark} d={HC_PATH} />
			</svg>
		</div>,
		{ width: size, height: size },
	);
}
