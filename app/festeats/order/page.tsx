import { OrderFlow } from "@/app/components/festdash/OrderFlow";

export const metadata = { title: "Order on FestEats" };

// FestEats sells food and drink. The flow is shared with FestDash (utils/festLines.ts).
export default function FestEatsOrderPage() {
  return <OrderFlow line="festeats" />;
}
