import { authenticatedClient } from "$lib/server/rpc.js";
import { MapService } from "$lib/gen/map/v1/map_pb.js";
import type { Placement } from "$lib/gen/map/v1/map_pb.js";

export async function loadProfileMap(
  userId: string,
  profileId: string
): Promise<{ placements: Placement[] }> {
  const client = authenticatedClient(MapService, userId);
  try {
    const res = await client.getProfileMap({ profileId });
    return { placements: res.placements };
  } catch {
    return { placements: [] };
  }
}
