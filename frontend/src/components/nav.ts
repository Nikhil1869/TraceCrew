import { FileSearch, ListTree, OctagonPause, Route, ScanSearch, Swords, TrendingUp, Waypoints } from "lucide-react";

export const NAV = [
  { to: "/recovery", label: "Investigations", icon: Route, key: "1" },
  { to: "/network", label: "Network", icon: Waypoints, key: "2" },
  { to: "/discovery", label: "Discovery", icon: ScanSearch, key: "3" },
  { to: "/decisions", label: "Decisions", icon: ListTree, key: "4" },
  { to: "/reputation", label: "Reputation", icon: TrendingUp, key: "5" },
  { to: "/attacks", label: "Attacks", icon: Swords, key: "6" },
  { to: "/reports", label: "Reports", icon: FileSearch, key: "7" },
  { to: "/controls", label: "Controls", icon: OctagonPause, key: "8" },
] as const;
