import { error } from "@sveltejs/kit";
import { authenticatedClient } from "$lib/server/rpc.js";
import { ProfileService } from "$lib/gen/profile/v1/profile_pb.js";
import { resolveVariant } from "$lib/profile/variants.js";
import { VARIANT_DATA } from "$lib/profile/variants.server.js";
import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";
import type { Molecule } from "$lib/gen/molecule/v1/molecule_pb.js";
import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";
import type { Placement } from "$lib/gen/map/v1/map_pb.js";

export async function load({ params, locals, parent, url }) {
  if (!locals.userId) error(401, "Unauthorized");

  const username = params.handle.slice(1);

  const { profiles, activeProfileId } = await parent();

  const profileClient = authenticatedClient(ProfileService, locals.userId);

  let profile: Profile;
  try {
    const res = await profileClient.getProfileByUsername({ username });
    if (!res.profile) error(404, "Profile not found");
    profile = res.profile;
  } catch {
    error(404, "Profile not found");
  }

  const variant = resolveVariant(url.searchParams.get("v"));
  const dataCfg = VARIANT_DATA[variant];

  let molecules: Molecule[] = [];
  let atoms: Atom[] = [];
  let placements: Placement[] = [];
  let hasNextPage = false;
  if (dataCfg.kind === "molecules") {
    ({ molecules, hasNextPage } = await dataCfg.load(locals.userId, profile.id));
  } else if (dataCfg.kind === "atoms") {
    ({ atoms, hasNextPage } = await dataCfg.load(locals.userId, profile.id));
  } else {
    ({ placements } = await dataCfg.load(locals.userId, profile.id));
  }

  const isOwner = (profiles as Profile[]).some((p) => p.id === profile.id);
  const isActiveProfile = activeProfileId === profile.id;

  return { variant, profile, molecules, atoms, placements, hasNextPage, isOwner, isActiveProfile };
}
