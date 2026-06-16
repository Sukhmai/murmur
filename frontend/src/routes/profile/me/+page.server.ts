import { error } from "@sveltejs/kit";
import { resolveVariant } from "$lib/profile/variants.js";
import { VARIANT_DATA } from "$lib/profile/variants.server.js";
import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";
import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";
import type { Placement } from "$lib/gen/map/v1/map_pb.js";

export async function load({ locals, parent, url }) {
  if (!locals.userId) error(401, "Unauthorized");

  const { profiles, activeProfileId } = await parent();

  const profile =
    (profiles as Profile[]).find((p) => p.id === activeProfileId) ??
    (profiles as Profile[])[0] ??
    null;

  if (!profile) error(404, "No profile found");

  const variant = resolveVariant(url.searchParams.get("v"));
  const dataCfg = VARIANT_DATA[variant];

  let atoms: Atom[] = [];
  let placements: Placement[] = [];
  let hasNextPage = false;
  if (dataCfg.kind === "atoms") {
    ({ atoms, hasNextPage } = await dataCfg.load(locals.userId, profile.id));
  } else {
    ({ placements } = await dataCfg.load(locals.userId, profile.id));
  }

  return { variant, profile, atoms, placements, hasNextPage, isOwner: true, isActiveProfile: true };
}
