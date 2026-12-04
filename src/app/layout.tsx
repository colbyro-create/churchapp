import type { Metadata, Viewport } from "next";
import {
	Geist_Mono,
	Inter,
	Montserrat,
	Source_Serif_4,
} from "next/font/google";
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
};

export const viewport: Viewport = { themeColor: "#0b2e36" };

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html
			lang="en"
			className={`dark ${inter.variable} ${montserrat.variable} ${sourceSerif.variable} ${geistMono.variable} h-full antialiased`}
		>
			<body className="flex min-h-full flex-col">{children}</body>
		</html>
	);
}
