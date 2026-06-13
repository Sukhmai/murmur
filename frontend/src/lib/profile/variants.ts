// Server-safe variant identity: names + resolver only. Imports NO components and
// NO server modules, so both +page.server.ts and the client can use it.

export const VARIANT_NAMES = ["molecule", "slots", "slotmap", "atoms"] as const;
export type VariantName = (typeof VARIANT_NAMES)[number];

export const DEFAULT_VARIANT: VariantName = "molecule";

export function resolveVariant(v: string | null | undefined): VariantName {
  return (VARIANT_NAMES as readonly string[]).includes(v ?? "")
    ? (v as VariantName)
    : DEFAULT_VARIANT;
}
