import type { ApiFromModules } from "convex/server";
import type * as brokerageAdmin from "../convex/brokerageAdmin";

// Derive on the backend's Convex version; the separate admin package may lag it.
export type BrokerageAdminApi = ApiFromModules<{
  brokerageAdmin: typeof brokerageAdmin;
}>["brokerageAdmin"];
