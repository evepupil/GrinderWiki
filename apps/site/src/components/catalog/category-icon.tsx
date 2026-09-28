import {
  Backpack,
  Coffee,
  Cone,
  Disc3,
  Droplet,
  Hand,
  Infinity as InfinityIcon,
  LayoutGrid,
  Scale,
  Target,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { CategoryId } from "@/lib/catalog/categories";

const ICONS: Record<CategoryId, LucideIcon> = {
  all: LayoutGrid,
  electric: Zap,
  manual: Hand,
  flat: Disc3,
  conical: Cone,
  "large-burrs": Target,
  stepless: InfinityIcon,
  portable: Backpack,
  scale: Scale,
  espresso: Coffee,
  "pour-over": Droplet,
};

export function CategoryIcon({ id, className }: { id: CategoryId; className?: string }) {
  const Icon = ICONS[id];
  return <Icon className={className} strokeWidth={1.5} aria-hidden="true" />;
}
