import type { Order } from "@/lib/types";
import type { Dispatch, SetStateAction } from "react";
import { createContext, useContext } from "react";

interface OrdersContextValue {
  orders: Order[];
  setOrders: Dispatch<SetStateAction<Order[]>>;
}

// Orders are fetched and kept live (orders table) in the dashboard layout.
// OrdersBoard reads them from here and keeps order_items live through setOrders,
// and Ticket uses updateOrderFields for optimistic updates without prop drilling back up

//TODO: context should be in the provider folder
export const OrdersContext = createContext<OrdersContextValue | null>(null);

export function useOrders() {
  const context = useContext(OrdersContext);
  if (!context) {
    throw new Error("useOrders must be used within the dashboard layout");
  }
  const { orders, setOrders } = context;

  // Optimistic updates to order fields (status, items)
  function updateOrderFields(orderId: number, updates: Partial<Order>) {
    setOrders((prev) =>
      prev.map((order) =>
        order.id === orderId ? { ...order, ...updates } : order,
      ),
    );
  }

  return { orders, setOrders, updateOrderFields };
}
