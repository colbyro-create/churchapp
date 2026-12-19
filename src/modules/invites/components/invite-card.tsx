"use client";

// Invite card (docs/07 § 111): the same everywhere — a branded QR code,
// the short link with Copy and Share (the phone's share sheet), and
// downloads: a letter-size poster and the code alone for slides.

import { Check, Copy, Download, FileImage, Share } from "lucide-react";
import { useEffect, useState } from "react";
import { HC_PATH, HcMark } from "@/components/brand/hc-mark";
import { Button } from "@/components/ui/button";
import { qrPath, wrapWords } from "../rules";

const DEEP = "#0B2E36";
const TEAL = "#0197B2";
const TEAL_TEXT = "#016E82";
const QUIET = 4; // blank modules around the code, so phones can read it

export type InviteCardProps = {
	url: string;
	size: number;
	bits: string;
	title: string;
	kicker: string;
	/** A line under the title: date, time, meeting schedule… */
	detail?: string | null;
	/** Times the short link was used (leaders only). */
	opens?: number | null;
};

function fileSlug(name: string) {
	return (
		name
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-|-$/g, "") || "invite"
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

export function InviteCard({
	url,
	size,
	bits,
	title,
	kicker,
	detail,
	opens,
}: InviteCardProps) {
	const [copied, setCopied] = useState(false);
	const [canShare, setCanShare] = useState(false);
	const full = size + QUIET * 2;
	const shortUrl = url.replace(/^https?:\/\//, "");

	useEffect(() => {
		setCanShare(typeof navigator !== "undefined" && "share" in navigator);
	}, []);

	function downloadCode() {
		const px = Math.max(8, Math.floor(1200 / full));
		const canvas = document.createElement("canvas");
		canvas.width = canvas.height = full * px;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;
		drawCode(ctx, size, bits, 0, 0, px);
		save(canvas, `${fileSlug(title)}-qr.png`);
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
		ctx.fillText(kicker.toUpperCase(), W / 2, 300);

		ctx.fillStyle = DEEP;
		ctx.font = `800 84px ${heading}`;
		let y = 400;
		for (const line of wrapWords(title, 22)) {
			ctx.fillText(line, W / 2, y);
			y += 96;
		}
		if (detail) {
			ctx.fillStyle = "#3d5a61";
			ctx.font = `500 38px ${body}`;
			for (const line of wrapWords(detail, 44, 2)) {
				ctx.fillText(line, W / 2, y + 4);
				y += 52;
			}
			y += 8;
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
		ctx.font = `500 30px ${body}`;
		ctx.fillText(shortUrl, W / 2, codeTop + codeW + 118);
		ctx.fillStyle = TEAL_TEXT;
		ctx.font = `700 30px ${heading}`;
		ctx.fillText("Heart City Church", W / 2, H - 70);
		save(canvas, `${fileSlug(title)}-poster.png`);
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

	async function share() {
		try {
			await navigator.share({ title, text: `${kicker}: ${title}`, url });
		} catch {
			// Closed the share sheet, or sharing isn't allowed here.
		}
	}

	return (
		<div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start sm:gap-6">
			<div className="flex w-full max-w-[17rem] shrink-0 flex-col items-center gap-2 rounded-3xl bg-white p-5 text-center text-[#0B2E36] shadow-sm ring-1 ring-black/10">
				<HcMark className="h-7 text-[#0197B2]" title="" />
				<p className="font-bold font-heading text-[#016E82] text-xs uppercase tracking-widest">
					{kicker}
				</p>
				<p className="font-extrabold font-heading text-lg leading-tight">
					{title}
				</p>
				{detail ? <p className="text-[#3d5a61] text-sm">{detail}</p> : null}
				<svg
					viewBox={`${-QUIET} ${-QUIET} ${full} ${full}`}
					className="mt-1 w-full max-w-[220px]"
					role="img"
					shapeRendering="crispEdges"
				>
					<title>{`QR code that opens ${title}`}</title>
					<rect x={-QUIET} y={-QUIET} width={full} height={full} fill="#fff" />
					<path d={qrPath(size, bits)} fill="#000" />
				</svg>
				<p className="font-semibold text-sm">{shortUrl}</p>
			</div>
			<div className="flex w-full min-w-0 flex-col gap-3">
				<div className="flex min-w-0 items-center gap-2 rounded-full border border-border bg-background py-1 pr-1 pl-4">
					<span className="min-w-0 flex-1 truncate font-semibold text-sm">
						{shortUrl}
					</span>
					<Button type="button" size="sm" variant="outline" onClick={copy}>
						{copied ? (
							<Check className="size-4" aria-hidden />
						) : (
							<Copy className="size-4" aria-hidden />
						)}
						{copied ? "Copied" : "Copy"}
					</Button>
				</div>
				<div className="flex flex-wrap gap-2">
					{canShare ? (
						<Button type="button" onClick={share}>
							<Share className="size-4" aria-hidden /> Share
						</Button>
					) : null}
					<Button
						type="button"
						variant={canShare ? "outline" : "default"}
						onClick={downloadPoster}
					>
						<FileImage className="size-4" aria-hidden /> Download poster
					</Button>
					<Button type="button" variant="outline" onClick={downloadCode}>
						<Download className="size-4" aria-hidden /> QR code only
					</Button>
				</div>
				<p className="text-muted-foreground text-sm">
					Share sends the link by text, email or AirDrop. Print the poster or
					put the QR code on a slide — people open their phone&rsquo;s camera
					and point it at the code.
				</p>
				{opens != null ? (
					<p className="text-muted-foreground text-sm">
						This link has been opened {opens} {opens === 1 ? "time" : "times"}.
					</p>
				) : null}
			</div>
		</div>
	);
}
