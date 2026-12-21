import { FestLanding } from "@/app/components/festdash/FestLanding";

export const metadata = {
  title: "FestEats — Festival Food Delivered to Your Campsite",
  description:
    "FestEats is festival delivery for food and drinks. Order from the food vendors at your festival and a runner brings it to your campsite, guided by landmark directions and a live GPS ping. No street address needed. Crafts, gear and supplies are on FestDash.",
};

// FestEats sells food and drink; goods are FestDash (utils/festLines.ts).
export default function FestEatsPage() {
  return <FestLanding line="festeats" />;
}
