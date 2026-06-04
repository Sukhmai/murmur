import { error } from "@sveltejs/kit";
import { loadProfileAtoms } from "$lib/server/atoms.js";
import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";

export async function load({ locals, parent }) {
  if (!locals.userId) error(401, "Unauthorized");

  const { profiles, activeProfileId } = await parent();

  const profile =
    (profiles as Profile[]).find((p) => p.id === activeProfileId) ??
    (profiles as Profile[])[0] ??
    null;

  if (!profile) error(404, "No profile found");

  const { atoms, hasNextPage } = await loadProfileAtoms(locals.userId, profile.id);

  // /profile/me is always the active profile — both flags are true by definition
  return { profile, atoms, hasNextPage, isOwner: true, isActiveProfile: true };
}
