import { createClient, transport } from "$lib/server/rpc.js";
import { ProfileService } from "$lib/gen/profile/v1/profile_pb.js";
import { json } from "@sveltejs/kit";

export async function GET({ url }) {
  const client = createClient(ProfileService, transport);
  const cursorTime = url.searchParams.get("cursorTime") ?? "";
  const cursorId = url.searchParams.get("cursorId") ?? "";
  const pageSize = Math.min(parseInt(url.searchParams.get("pageSize") ?? "20"), 100);

  const res = await client.listAllProfiles({ cursorTime, cursorId, pageSize });

  return json({
    profiles: res.profiles.map((p) => ({
      id: p.id,
      username: p.username,
      bio: p.bio,
      avatarUrl: p.avatarUrl,
      createdAt: p.createdAt,
    })),
    hasNextPage: res.hasNextPage,
  });
}
