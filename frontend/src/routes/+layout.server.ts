import { authenticatedClient } from "$lib/server/rpc.js";
import { ProfileService } from "$lib/gen/profile/v1/profile_pb.js";
import { ACTIVE_PROFILE_COOKIE } from "$lib/server/session.js";
import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";

export async function load({ locals, cookies }) {
  if (!locals.userId) {
    return { profiles: [] as Profile[], activeProfileId: null, isLoggedIn: false };
  }

  const client = authenticatedClient(ProfileService, locals.userId);
  let profiles: Profile[] = [];

  try {
    const res = await client.listProfiles({});
    profiles = res.profiles;
  } catch {
    // Non-fatal: render the shell without profiles rather than crashing
    return { profiles: [] as Profile[], activeProfileId: null };
  }

  const cookieValue = cookies.get(ACTIVE_PROFILE_COOKIE);
  const activeProfileId =
    profiles.find((p) => p.id === cookieValue)?.id ?? profiles[0]?.id ?? null;

  return { profiles, activeProfileId, isLoggedIn: true };
}
