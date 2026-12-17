import type { ComponentType, CSSProperties } from "react";
import { IconPlant, IconTrees } from "@tabler/icons-react";
import type { Pool } from "@/lib/ipc";
import { HeartwoodIcon } from "./heartwood-icon";
import { RingsIcon } from "./rings-icon";
import "./pool-tile.css";

export type PoolGlyph = ComponentType<{ className?: string }>;

export const POOL_ICON: Record<Pool, PoolGlyph> = {
  ironwood: HeartwoodIcon,
  orchard: IconTrees,
  sapling: IconPlant,
  transparent: RingsIcon,
  pqTransparent: RingsIcon,
};

// Each tile samples its own patch of the ceramic texture, offset by a stable
// hash of the pool name, so the four tiles do not read as one stamp and the
// patch does not change between renders.
export function texturePhase(pool: Pool): CSSProperties {
  let h = 7;
  for (const c of pool) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { "--tile-phase": `${h % 100}% ${(h >>> 8) % 100}%` } as CSSProperties;
}
