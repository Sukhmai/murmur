import { error } from "@sveltejs/kit";
import { clientFor } from "$lib/server/rpc.js";
import { ProfileService } from "$lib/gen/profile/v1/profile_pb.js";
import { loadProfileMap } from "$lib/server/map.js";
import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";

export async function load({ params, locals, parent }) {
  const username = params.handle.slice(1);

  const { profiles, activeProfileId } = await parent();

  const userId = locals.userId ?? undefined;
  const profileClient = clientFor(ProfileService, userId);

  let profile: Profile;
  try {
    const res = await profileClient.getProfileByUsername({ username });
    if (!res.profile) error(404, "Profile not found");
    profile = res.profile;
  } catch {
    error(404, "Profile not found");
  }

  const { placements } = await loadProfileMap(userId, profile.id);

  const isOwner = (profiles as Profile[]).some((p) => p.id === profile.id);
  const isActiveProfile = activeProfileId === profile.id;

  return { profile, placements, isOwner, isActiveProfile };
}
