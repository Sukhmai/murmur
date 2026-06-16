import { error } from "@sveltejs/kit";
import { loadProfileMap } from "$lib/server/map.js";
import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";

export async function load({ locals, parent }) {
  if (!locals.userId) error(401, "Unauthorized");

  const { profiles, activeProfileId } = await parent();

  const profile =
    (profiles as Profile[]).find((p) => p.id === activeProfileId) ??
    (profiles as Profile[])[0] ??
    null;

  if (!profile) error(404, "No profile found");

  const { placements } = await loadProfileMap(locals.userId, profile.id);

  return { profile, placements, isOwner: true, isActiveProfile: true };
}
