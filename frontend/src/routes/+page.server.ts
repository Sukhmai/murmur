import { createClient, transport } from "$lib/server/rpc.js";
import { ProfileService } from "$lib/gen/profile/v1/profile_pb.js";
import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";

export async function load() {
  const client = createClient(ProfileService, transport);
  let profiles: Profile[] = [];
  let hasNextPage = false;

  try {
    const res = await client.listAllProfiles({ pageSize: 20 });
    profiles = res.profiles;
    hasNextPage = res.hasNextPage;
  } catch {
    // Non-fatal: render empty state rather than crashing
  }

  return { profiles, hasNextPage };
}
