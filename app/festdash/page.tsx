import { FestLanding } from "@/app/components/festdash/FestLanding";

export const metadata = {
  title: "FestDash — Festival Goods Delivered to Your Campsite",
  description:
    "FestDash is festival delivery for goods. Order crafts, clothing, gear and supplies from vendors at your festival and a runner brings it to your campsite, guided by landmark directions and a live GPS ping. No street address needed. Food and drinks are on FestEats.",
};

// FestDash sells goods; food is FestEats (utils/festLines.ts).
export default function FestDashPage() {
  return <FestLanding line="festdash" />;
}
