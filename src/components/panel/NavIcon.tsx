import {
  Activity,
  ChartColumn,
  CircleCheck,
  FileText,
  Folder,
  Globe,
  LayoutGrid,
  Mail,
  MessageCircle,
  Puzzle,
  ReceiptText,
  Settings,
  Smartphone,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { NavId } from "@/lib/nav";

const ICONS: Record<NavId, LucideIcon> = {
  overview: LayoutGrid,
  apps: Smartphone,
  visitors: ChartColumn,
  uptime: Activity,
  messages: MessageCircle,
  mail: Mail,
  files: Folder,
  addons: Puzzle,
  issues: Wrench,
  billing: ReceiptText,
  approvals: CircleCheck,
  reports: FileText,
  domains: Globe,
  settings: Settings,
};

export function NavIcon({ id }: { id: NavId }) {
  const Icon = ICONS[id];
  return <Icon aria-hidden="true" strokeWidth={1.75} />;
}
