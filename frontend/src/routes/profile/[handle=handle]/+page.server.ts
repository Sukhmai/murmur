import { error } from "@sveltejs/kit";
import { authenticatedClient } from "$lib/server/rpc.js";
import { ProfileService } from "$lib/gen/profile/v1/profile_pb.js";
import { loadProfileMolecules } from "$lib/server/molecules.js";
import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";

export async function load({ params, locals, parent }) {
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

  const { molecules, hasNextPage } = await loadProfileMolecules(locals.userId, profile.id);

  const isOwner = (profiles as Profile[]).some((p) => p.id === profile.id);
  const isActiveProfile = activeProfileId === profile.id;

  return { profile, molecules, hasNextPage, isOwner, isActiveProfile };
}
