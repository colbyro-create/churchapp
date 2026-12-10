"use client";

// A group's QR code (docs/07 § 45): shown on screen, and downloadable as a
// letter-size poster or as the code alone (PNG) for bulletins and slides.

import { Check, Copy, Download, FileImage } from "lucide-react";
import { useState } from "react";
import { HC_PATH, HcMark } from "@/components/brand/hc-mark";
import { Button } from "@/components/ui/button";
import { qrPath, wrapWords } from "../qr-rules";

const DEEP = "#0B2E36";
const TEAL = "#0197B2";
const TEAL_TEXT = "#016E82";
const QUIET = 4; // blank modules around the code, so phones can read it

function slug(name: string) {
	return (
		name
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-|-$/g, "") || "group"
	);
}

function fontOf(selector: string, fallback: string) {
	const el = document.querySelector(selector);
	return el ? getComputedStyle(el).fontFamily : fallback;
}

function drawCode(
	ctx: CanvasRenderingContext2D,
	size: number,
	bits: string,
	x: number,
	y: number,
	px: number,
) {
	ctx.fillStyle = "#ffffff";
	ctx.fillRect(x, y, (size + QUIET * 2) * px, (size + QUIET * 2) * px);
	ctx.fillStyle = "#000000";
	for (let r = 0; r < size; r++) {
		for (let c = 0; c < size; c++) {
			if (bits[r * size + c] === "1") {
				ctx.fillRect(x + (c + QUIET) * px, y + (r + QUIET) * px, px, px);
			}
		}
	}
}

function save(canvas: HTMLCanvasElement, filename: string) {
	canvas.toBlob((blob) => {
		if (!blob) return;
		const a = document.createElement("a");
		a.href = URL.createObjectURL(blob);
		a.download = filename;
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
	}, "image/png");
}

export function GroupQrCode({
	url,
	size,
	bits,
	groupName,
	scheduleText,
}: {
	url: string;
	size: number;
	bits: string;
	groupName: string;
	scheduleText: string | null;
}) {
	const [copied, setCopied] = useState(false);
	const full = size + QUIET * 2;

	function downloadCode() {
		const px = Math.max(8, Math.floor(1200 / full));
		const canvas = document.createElement("canvas");
		canvas.width = canvas.height = full * px;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;
		drawCode(ctx, size, bits, 0, 0, px);
		save(canvas, `${slug(groupName)}-qr.png`);
	}

	function downloadPoster() {
		// Letter size at 150 dpi.
		const W = 1275;
		const H = 1650;
		const canvas = document.createElement("canvas");
		canvas.width = W;
		canvas.height = H;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;
		const heading = fontOf("h1, h2", "sans-serif");
		const body = fontOf("body", "sans-serif");
		ctx.fillStyle = "#ffffff";
		ctx.fillRect(0, 0, W, H);
		ctx.fillStyle = TEAL;
		ctx.fillRect(0, 0, W, 24);

		// HC mark
		const markW = 190;
		const scale = markW / 472;
		ctx.save();
		ctx.translate((W - markW) / 2, 90);
		ctx.scale(scale, scale);
		ctx.fillStyle = TEAL;
		ctx.fill(new Path2D(HC_PATH));
		ctx.restore();

		ctx.textAlign = "center";
		ctx.textBaseline = "alphabetic";
		ctx.fillStyle = TEAL_TEXT;
		ctx.font = `700 34px ${heading}`;
		ctx.fillText("SCAN TO JOIN", W / 2, 300);

		ctx.fillStyle = DEEP;
		ctx.font = `800 84px ${heading}`;
		const lines = wrapWords(groupName, 22);
		let y = 400;
		for (const line of lines) {
			ctx.fillText(line, W / 2, y);
			y += 96;
		}
		if (scheduleText) {
			ctx.fillStyle = "#3d5a61";
			ctx.font = `500 38px ${body}`;
			ctx.fillText(scheduleText, W / 2, y + 4);
			y += 60;
		}

		const codeTop = y + 30;
		const room = H - codeTop - 230;
		const px = Math.max(6, Math.floor(Math.min(820, room) / full));
		const codeW = full * px;
		drawCode(ctx, size, bits, (W - codeW) / 2, codeTop, px);

		ctx.fillStyle = DEEP;
		ctx.font = `600 36px ${body}`;
		ctx.fillText(
			"Open your phone's camera and point it here",
			W / 2,
			codeTop + codeW + 70,
		);
		ctx.fillStyle = "#3d5a61";
		ctx.font = `400 24px ${body}`;
		ctx.fillText(url.replace(/^https?:\/\//, ""), W / 2, codeTop + codeW + 115);
		ctx.fillStyle = TEAL_TEXT;
		ctx.font = `700 30px ${heading}`;
		ctx.fillText("Heart City Church", W / 2, H - 70);
		save(canvas, `${slug(groupName)}-poster.png`);
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(url);
			setCopied(true);
			setTimeout(() => setCopied(false), 2000);
		} catch {
			// Clipboard blocked; the link is on screen to copy by hand.
		}
	}

	return (
		<div className="flex flex-col items-center gap-4">
			<div className="flex w-full max-w-xs flex-col items-center gap-3 rounded-3xl bg-white p-5 text-center text-[#0B2E36] shadow-sm ring-1 ring-black/10">
				<HcMark className="h-7 text-[#0197B2]" title="" />
				<p className="font-bold font-heading text-[#016E82] text-xs uppercase tracking-widest">
					Scan to join
				</p>
				<p className="font-extrabold font-heading text-lg leading-tight">
					{groupName}
				</p>
				<svg
					viewBox={`${-QUIET} ${-QUIET} ${full} ${full}`}
					className="w-full max-w-[240px]"
					role="img"
					shapeRendering="crispEdges"
				>
					<title>{`QR code that opens ${groupName}`}</title>
					<rect x={-QUIET} y={-QUIET} width={full} height={full} fill="#fff" />
					<path d={qrPath(size, bits)} fill="#000" />
				</svg>
			</div>
			<div className="flex flex-wrap justify-center gap-2">
				<Button type="button" onClick={downloadPoster}>
					<FileImage className="size-4" aria-hidden /> Download poster
				</Button>
				<Button type="button" variant="outline" onClick={downloadCode}>
					<Download className="size-4" aria-hidden /> QR code only
				</Button>
				<Button type="button" variant="outline" onClick={copy}>
					{copied ? (
						<Check className="size-4" aria-hidden />
					) : (
						<Copy className="size-4" aria-hidden />
					)}
					{copied ? "Copied" : "Copy link"}
				</Button>
			</div>
			<p className="break-all text-center text-muted-foreground text-xs">
				{url}
			</p>
		</div>
	);
}
