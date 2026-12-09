/**
 * Rescue has its own web-app manifest (owner, 2026-12-08), so "Add to Home
 * Screen" from a /rescue page gives a red Rescue icon that opens straight on
 * the button, separate from the NorthEDM app. The manifest and icons are
 * static files in /public.
 */
export const viewport = { themeColor: "#C81818" };

export const metadata = {
  title: "Rescue",
  description:
    "Free. At a festival and need help? Send your location to the on-site medical and security team in one tap.",
  manifest: "/rescue.webmanifest",
  appleWebApp: { capable: true, title: "Rescue", statusBarStyle: "black-translucent" as const },
  icons: { icon: "/icons/rescue-192.png", apple: "/icons/rescue-apple-touch.png" },
};

export default function RescueLayout({ children }: { children: React.ReactNode }) {
  return children;
}
