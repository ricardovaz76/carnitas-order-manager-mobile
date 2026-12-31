import UserMenu from "@/components/UserMenu";
import { AppResumeContext } from "@/hooks/useAppResume";
import { CustomerInfoContext } from "@/hooks/useCustomerInfo";
import { DeliveryDriversProvider } from "@/hooks/useDeliveryDrivers";
import { OrdersContext } from "@/hooks/useOrders";
import { registerForPushNotifications } from "@/lib/notifications/registerForPushNotifications";
import { getDeliveryCustomerInfo } from "@/lib/queries/customer-info-queries";
import { getDeliveryDrivers, getDriverIdForUser } from "@/lib/queries/get-delivery-drivers-queries";
import { getActiveOrders } from "@/lib/queries/get-order-queries";
import {
  createHandleDelete as createHandleCustomerInfoDelete,
  createHandleInsert as createHandleCustomerInfoInsert,
  createHandleUpdate as createHandleCustomerInfoUpdate,
} from "@/lib/realtime-handlers/customerInfoRealtimeHandlers";
import { createHandleInsert, createHandleUpdate } from "@/lib/realtime-handlers/driverRealtimeHandler";
import {
  createHandleDelete as createHandleOrderDelete,
  createHandleInsert as createHandleOrderInsert,
  createHandleUpdate as createHandleOrderUpdate,
} from "@/lib/realtime-handlers/orderRealtimeHandlers";
import { supabase } from "@/lib/supabase/supabase";
import { CustomerInfo, CustomerInfoRow, Driver, Order, OrderRow } from "@/lib/types";
import { COLORS } from "@/styles/StyleTokens";
import { Tabs } from "expo-router";
import { Navigation, ReceiptText, Truck } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { AppState, AppStateStatus, Image, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

function Header({ displayName }: { displayName: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
      <View style={styles.headerLeft}>
        <Image source={require('../../../assets/images/header-avatar.png')} style={styles.headerLogo}/>
      </View>
      <UserMenu displayName={displayName} />
    </View>
  );
}

export default function DashboardLayout() {
  const [displayName, setDisplayName] = useState("");
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo[]>([]);
  const [currentDriverId, setCurrentDriverId] = useState<string | null>(null);
  const [resumeSignal, setResumeSignal] = useState(0);
  const appState = useRef<AppStateStatus>(AppState.currentState);
  const insets = useSafeAreaInsets();

  // registers user for notifications (if they have not yet registered then a request will be made for permission)
  useEffect(() => {
    void registerForPushNotifications();
  }, []);

  // Listener that keeps track of the app state (app running foreground/background)
  // This is important to refetch data on app state returning to foreground
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      const cameToForeground = appState.current.match(/inactive|background/) && nextState === "active";
      if (cameToForeground) {
        setResumeSignal((prev) => prev+1);
      }

      appState.current = nextState;
    });
    return () => subscription.remove();
  }, []);

  // Grabs the current user's display name for the layout header and their driver id (null if not a driver)
  useEffect(() => {
    async function loadUser() {
      const { data: { user }, } = await supabase.auth.getUser();
      if (!user) {
        return;
      } 

      const { data } = await supabase
        .from("users")
        .select("display_name")
        .eq("id", user.id)
        .single();

      setDisplayName(data?.display_name ?? "");
      setCurrentDriverId(await getDriverIdForUser(user.id));
    }
    loadUser();
  }, []);

  // initial fetch delivery drivers list
  useEffect(() => {
    async function  loadDrivers() {
      const driverData = await getDeliveryDrivers();
      setDrivers(driverData);
    }
    loadDrivers();
  }, [resumeSignal]);
  
  // realtime listeners to update driver status live
  useEffect(() => {
    const handleInsert = createHandleInsert(setDrivers);
    const handleUpdate = createHandleUpdate(setDrivers);
    
    const channel = supabase
      .channel("delivery_drivers_changes")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "delivery_drivers" }, handleInsert)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "delivery_drivers" }, handleUpdate)
      .subscribe();
    
      return () => {
        supabase.removeChannel(channel);
      };
  }, []);

  // initial fetch of all active orders (with their order items)
  useEffect(() => {
    async function loadOrders() {
      const orderData = await getActiveOrders();
      setOrders(orderData);
    }
    loadOrders();
  }, [resumeSignal]);

  // realtime listeners to keep orders live (order_items live updates stay in OrdersBoard)
  // - INSERT on orders: new orders that have been submitted
  // - UPDATE on orders: order status and additional info changes, drops orders that are no longer active
  // - DELETE on orders: cancelled orders
  useEffect(() => {
    const handleInsert = createHandleOrderInsert(setOrders);
    const handleUpdate = createHandleOrderUpdate(setOrders);
    const handleDelete = createHandleOrderDelete(setOrders);

    const channel = supabase
      .channel("orders_changes")
      .on<OrderRow>("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, (payload) => {
        void handleInsert(payload);
      })
      .on<OrderRow>("postgres_changes", { event: "UPDATE", schema: "public", table: "orders" }, handleUpdate)
      .on<OrderRow>("postgres_changes", { event: "DELETE", schema: "public", table: "orders" }, handleDelete)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // initial fetch of customer info for all delivery orders
  useEffect(() => {
    async function loadCustomerInfo() {
      const customerInfoData = await getDeliveryCustomerInfo();
      setCustomerInfo(customerInfoData);
    }
    loadCustomerInfo();
  }, [resumeSignal]);

  // realtime listeners to keep customer info live
  // - INSERT/UPDATE on customer_info: new delivery orders, address, phone, and driver assignment changes
  // - DELETE on customer_info: a trigger deletes the row once its order is completed or cancelled
  useEffect(() => {
    const handleInsert = createHandleCustomerInfoInsert(setCustomerInfo);
    const handleUpdate = createHandleCustomerInfoUpdate(setCustomerInfo);
    const handleDelete = createHandleCustomerInfoDelete(setCustomerInfo);

    const channel = supabase
      .channel("customer_info_changes")
      .on<CustomerInfoRow>("postgres_changes", { event: "INSERT", schema: "public", table: "customer_info" }, handleInsert)
      .on<CustomerInfoRow>("postgres_changes", { event: "UPDATE", schema: "public", table: "customer_info" }, handleUpdate)
      .on<CustomerInfoRow>("postgres_changes", { event: "DELETE", schema: "public", table: "customer_info" }, handleDelete)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // When a delivery is reassigned away from this driver, assignDriverToOrder broadcasts
  // "delivery_removed" on this driver's channel, so customer info is refetched
  useEffect(() => {
    if (!currentDriverId) {
      return;
    }

    const channel = supabase
      .channel(`driver-${currentDriverId}`)
      .on("broadcast", { event: "delivery_removed" }, () => {
        void getDeliveryCustomerInfo().then(setCustomerInfo);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentDriverId]);

   return (
    <AppResumeContext.Provider value={resumeSignal}>
      <OrdersContext.Provider value={{ orders, setOrders }}>
        <CustomerInfoContext.Provider value={{ customerInfo, setCustomerInfo, currentDriverId }}>
          <DeliveryDriversProvider initialDrivers={drivers}>
            <Tabs
              screenOptions={{
                header: () => <Header displayName={displayName} />,
                tabBarActiveTintColor: COLORS.new,
                tabBarInactiveTintColor: COLORS.inkFaint,
                tabBarStyle: {
                  borderTopWidth: 1,
                  borderTopColor: COLORS.bgPanelEdge,
                  backgroundColor: COLORS.bgPanel,
                  height: 67 + insets.bottom,
                  paddingBottom: insets.bottom,
                  paddingTop: 8
                },
                tabBarLabelStyle: {
                  fontSize: 11,
                  fontWeight: "700",
                  textTransform: "uppercase",
                },
              }}
            >
              <Tabs.Screen name="index" options={{ title: "Orders", tabBarIcon: ({ color }) => <ReceiptText size={18} color={color} />, }}/>
              <Tabs.Screen name= "delivery" options={{ title: "Delivery", tabBarIcon: ({ color }) => <Navigation size={18} color={color}/>, }} />
              <Tabs.Screen name="drivers" options={{ title: "Drivers", tabBarIcon: ({ color }) => <Truck size={18} color={color} />, }}/>
            </Tabs>
          </DeliveryDriversProvider>
        </CustomerInfoContext.Provider>
      </OrdersContext.Provider>
    </AppResumeContext.Provider>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.bgPanelEdge,
    backgroundColor: COLORS.bgDeep,
  },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 12 },
  headerTitle: { fontSize: 18, fontWeight: "700", color: COLORS.paper },
  headerLogo: { width: 32, height: 32, borderRadius: 13 }
});
