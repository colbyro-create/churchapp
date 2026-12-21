import type { Metadata, Viewport } from "next";
import {
	Geist_Mono,
	Inter,
	Montserrat,
	Source_Serif_4,
} from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";

// Brand fonts (match heartcitychurch.net): Montserrat headings, Inter body.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const montserrat = Montserrat({
	variable: "--font-montserrat",
	subsets: ["latin"],
	weight: ["400", "600", "700", "800"],
});
// Scripture and quotes.
const sourceSerif = Source_Serif_4({
	variable: "--font-source-serif",
	subsets: ["latin"],
	style: ["italic"],
	weight: ["400", "600"],
});

const geistMono = Geist_Mono({
	variable: "--font-geist-mono",
	subsets: ["latin"],
});

export const metadata: Metadata = {
	title: { default: "Heart City Church", template: "%s · Heart City Church" },
	description: "Heart City Church — people, calendar, services and more.",
	// Leader app install settings; the congregation app (/my) overrides
	// these in its own layout (src/lib/pwa.ts).
	manifest: "/manifests/leaders.webmanifest",
	appleWebApp: {
		capable: true,
		title: "HC Leaders",
		statusBarStyle: "default",
	},
	icons: { apple: "/icons/leaders-180.png" },
};

export const viewport: Viewport = { themeColor: "#0b2e36" };

export default async function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	// Light pages by default (look C, docs/07 § 122); "hc-theme=dark" (set
	// from the account menu) switches. The side menu is Deep Water either way.
	const theme =
		(await cookies()).get("hc-theme")?.value === "dark" ? "dark" : "";
	return (
		<html
			lang="en"
			className={`${theme} ${inter.variable} ${montserrat.variable} ${sourceSerif.variable} ${geistMono.variable} h-full antialiased`}
		>
			<body className="flex min-h-full flex-col">{children}</body>
		</html>
	);
}
