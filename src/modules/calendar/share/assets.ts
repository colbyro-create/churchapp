// Fonts (OFL, assets/fonts) and brand SVGs for next/og share images.
// Loaded once per server instance.

import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

let assets: Promise<{
	fonts: {
		name: string;
		data: Buffer;
		weight: 400 | 600 | 700 | 800;
		style: "normal" | "italic";
	}[];
	mark: string;
	pattern: string;
}> | null = null;

export function loadShareAssets() {
	assets ??= (async () => {
		const f = (n: string) => readFile(join(process.cwd(), "assets/fonts", n));
		const svg = async (n: string) =>
			`data:image/svg+xml;base64,${(await readFile(join(process.cwd(), "public/brand", n))).toString("base64")}`;
		const [m8, m7, i4, i6, s6, mark, pattern] = await Promise.all([
			f("montserrat-latin-800-normal.woff"),
			f("montserrat-latin-700-normal.woff"),
			f("inter-latin-400-normal.woff"),
			f("inter-latin-600-normal.woff"),
			f("source-serif-4-latin-600-italic.woff"),
			svg("hc-mark-teal.svg"),
			svg("hc-pattern-tile.svg"),
		]);
		return {
			fonts: [
				{ name: "Montserrat", data: m8, weight: 800, style: "normal" },
				{ name: "Montserrat", data: m7, weight: 700, style: "normal" },
				{ name: "Inter", data: i4, weight: 400, style: "normal" },
				{ name: "Inter", data: i6, weight: 600, style: "normal" },
				{ name: "Source Serif", data: s6, weight: 600, style: "italic" },
			],
			mark,
			pattern,
		};
	})();
	return assets;
}
