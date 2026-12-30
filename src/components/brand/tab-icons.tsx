// Solid tab icons for the members app bottom bar (docs/07 § 83). Shapes from
// Phosphor Icons "fill" set (MIT License, (c) 2023 Phosphor Icons,
// github.com/phosphor-icons/core) — open-source, free to use; drawn on a
// 256 × 256 grid in the current text color.

import type { LucideIcon, LucideProps } from "lucide-react";
import { forwardRef } from "react";

type IconProps = { className?: string; "aria-hidden"?: "true" | boolean };

function Solid({ d, className }: { d: string; className?: string }) {
	return (
		<svg
			viewBox="0 0 256 256"
			fill="currentColor"
			className={className}
			aria-hidden="true"
		>
			<path d={d} />
		</svg>
	);
}

/** Groups — three people. */
export function GroupsIcon({ className }: IconProps) {
	return (
		<Solid
			className={className}
			d="M64.12,147.8a4,4,0,0,1-4,4.2H16a8,8,0,0,1-7.8-6.17,8.35,8.35,0,0,1,1.62-6.93A67.79,67.79,0,0,1,37,117.51a40,40,0,1,1,66.46-35.8,3.94,3.94,0,0,1-2.27,4.18A64.08,64.08,0,0,0,64,144C64,145.28,64,146.54,64.12,147.8Zm182-8.91A67.76,67.76,0,0,0,219,117.51a40,40,0,1,0-66.46-35.8,3.94,3.94,0,0,0,2.27,4.18A64.08,64.08,0,0,1,192,144c0,1.28,0,2.54-.12,3.8a4,4,0,0,0,4,4.2H240a8,8,0,0,0,7.8-6.17A8.33,8.33,0,0,0,246.17,138.89Zm-89,43.18a48,48,0,1,0-58.37,0A72.13,72.13,0,0,0,65.07,212,8,8,0,0,0,72,224H184a8,8,0,0,0,6.93-12A72.15,72.15,0,0,0,157.19,182.07Z"
		/>
	);
}

/** Serving — a handshake. */
export function ServingIcon({ className }: IconProps) {
	return (
		<Solid
			className={className}
			d="M254.3,107.91,228.78,56.85a16,16,0,0,0-21.47-7.15L182.44,62.13,130.05,48.27a8.14,8.14,0,0,0-4.1,0L73.56,62.13,48.69,49.7a16,16,0,0,0-21.47,7.15L1.7,107.9a16,16,0,0,0,7.15,21.47l27,13.51,55.49,39.63a8.06,8.06,0,0,0,2.71,1.25l64,16a8,8,0,0,0,7.6-2.1l40-40,15.08-15.08,26.42-13.21a16,16,0,0,0,7.15-21.46Zm-54.89,33.37L165,113.72a8,8,0,0,0-10.68.61C136.51,132.27,116.66,130,104,122L147.24,80h31.81l27.21,54.41Zm-41.87,41.86L99.42,168.61l-49.2-35.14,28-56L128,64.28l9.8,2.59-45,43.68-.08.09a16,16,0,0,0,2.72,24.81c20.56,13.13,45.37,11,64.91-5L188,152.66Zm-25.72,34.8a8,8,0,0,1-7.75,6.06,8.13,8.13,0,0,1-1.95-.24L80.41,213.33a7.89,7.89,0,0,1-2.71-1.25L51.35,193.26a8,8,0,0,1,9.3-13l25.11,17.94L126,208.24A8,8,0,0,1,131.82,217.94Z"
		/>
	);
}

/** Giving — a hand holding a heart. */
export function GivingIcon({ className }: IconProps) {
	return (
		<Solid
			className={className}
			d="M230.33,141.06a24.34,24.34,0,0,0-18.61-4.77C230.5,117.33,240,98.48,240,80c0-26.47-21.29-48-47.46-48A47.58,47.58,0,0,0,156,48.75,47.58,47.58,0,0,0,119.46,32C93.29,32,72,53.53,72,80c0,11,3.24,21.69,10.06,33a31.87,31.87,0,0,0-14.75,8.4L44.69,144H16A16,16,0,0,0,0,160v40a16,16,0,0,0,16,16H120a7.93,7.93,0,0,0,1.94-.24l64-16a6.94,6.94,0,0,0,1.19-.4L226,182.82l.44-.2a24.6,24.6,0,0,0,3.93-41.56Zm-10.9,27.15-38,16.18L119,200H56V155.31l22.63-22.62A15.86,15.86,0,0,1,89.94,128H140a12,12,0,0,1,0,24H112a8,8,0,0,0,0,16h32a8.32,8.32,0,0,0,1.79-.2l67-15.41.31-.08a8.6,8.6,0,0,1,6.3,15.9Z"
		/>
	);
}

/**
 * "KIDS" written in our heading font inside a thin rounded box, used in place
 * of a picture icon for the Kids section (docs/07 § 158). Drop-in for a
 * lucide icon: it keeps the same square box (so menu names line up) and the
 * badge spills a little past both sides.
 */
export const KidsIcon = forwardRef<SVGSVGElement, LucideProps>(
	function KidsIcon({ className, style, ...rest }, ref) {
		return (
			<svg
				ref={ref}
				viewBox="0 0 24 24"
				fill="none"
				overflow="visible"
				className={className}
				style={style}
				aria-hidden="true"
				{...pickAria(rest)}
			>
				<rect
					x="-4"
					y="4"
					width="32"
					height="16"
					rx="4.5"
					stroke="currentColor"
					strokeWidth="2"
				/>
				<text
					x="12"
					y="15.9"
					textAnchor="middle"
					fill="currentColor"
					fontSize="10.5"
					fontWeight="800"
					letterSpacing="0.4"
					style={{ fontFamily: "var(--font-heading)" }}
				>
					KIDS
				</text>
			</svg>
		);
	},
) as LucideIcon;

function pickAria(p: Record<string, unknown>) {
	return p["aria-label"] ? { "aria-label": p["aria-label"] as string } : {};
}
