import { OrderChat } from "@/components/marketplace/OrderChat";

export default async function MarketplaceOrderChatPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await params;
  return <OrderChat orderId={orderId} />;
}
