import MobileLayout from "@/components/MobileLayout";
import { useOrders } from "@/hooks/useOrders";
import {
  createHandleOrderItemDelete,
  createHandleOrderItemInsert,
  createHandleOrderItemUpdate,
} from "@/lib/realtime-handlers/orderRealtimeHandlers";
import { supabase } from "@/lib/supabase/supabase";
import type { OrderItemRow } from "@/lib/types";
import { useEffect } from "react";

// Orders are fetched and kept live (orders table) in the dashboard layout and read here via useOrders.
// This function uses a channel from supabase live to create listeners for the following:
// - INSERT on order_items: used to get new order items inserts from LLM parsing
// - DELETE on order_items: LLM deletes before re-inserting with new items to ensure it doesn't accidently duplicate order_items when reading full chat history along with new message
//  The delete listener is meant to ensure the deleted items are also deleted in the array for the specified order id
// - UPDATE on order_items: used to get updates on item name, quantity, and toppings
// Customer info (address, phone, driver id) is kept live in the dashboard layout and read by each Ticket via useCustomerInfoForOrder
export default function OrdersBoard() {
  const { orders, setOrders } = useOrders();

  useEffect(() => {
    const handleOrderItemInsert = createHandleOrderItemInsert(setOrders);
    const handleOrderItemDelete = createHandleOrderItemDelete(setOrders);
    const handleOrderItemUpdate = createHandleOrderItemUpdate(setOrders);

    const channel = supabase
      .channel("order_items_changes")
      .on<OrderItemRow>( "postgres_changes", { event: "INSERT", schema: "public", table: "order_items" }, handleOrderItemInsert,)
      .on<OrderItemRow>( "postgres_changes", { event: "DELETE", schema: "public", table: "order_items" }, handleOrderItemDelete,)
      .on<OrderItemRow>( "postgres_changes", { event: "UPDATE", schema: "public", table: "order_items" }, handleOrderItemUpdate,)
      .subscribe();

    return () => {
      supabase.removeChannel(channel).catch((error) => {
        console.error("Failed to remove channel:", error);
      });
    };
  }, [setOrders]);

  return <MobileLayout orders={orders} />;
}
