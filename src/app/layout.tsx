import { ClerkProvider } from "@clerk/nextjs";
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

// ClerkProvider requires `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` to initialize.
// When the key is absent (early dev, Playwright e2e with dev-stub only) we
// skip the provider and render the app directly — any Clerk UI (SignOutButton,
// SignIn, etc.) is already gated on `user.clerkId` or dedicated routes, so
// it's never rendered in this mode.
function AuthProvider({ children }: { children: React.ReactNode }) {
	if (process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) {
		return <ClerkProvider>{children}</ClerkProvider>;
	}
	return <>{children}</>;
}

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<AuthProvider>
			<html
				lang="en"
				className={`dark ${inter.variable} ${montserrat.variable} ${sourceSerif.variable} ${geistMono.variable} h-full antialiased`}
			>
				<body className="flex min-h-full flex-col">{children}</body>
			</html>
		</AuthProvider>
	);
}
