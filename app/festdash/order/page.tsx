import { OrderFlow } from "@/app/components/festdash/OrderFlow";

export const metadata = { title: "Order on FestDash" };

// FestDash sells goods. The flow is shared with FestEats (utils/festLines.ts).
export default function FestDashOrderPage() {
  return <OrderFlow line="festdash" />;
}
