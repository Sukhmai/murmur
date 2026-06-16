import { redirect, fail } from "@sveltejs/kit";
import { authenticatedClient } from "$lib/server/rpc.js";
import { ProfileService } from "$lib/gen/profile/v1/profile_pb.js";

export async function load({ locals }) {
  if (!locals.userId) redirect(303, "/login");
}

export const actions = {
  default: async ({ request, locals }) => {
    if (!locals.userId) redirect(303, "/login");

    const data = await request.formData();
    const username = data.get("username")?.toString().trim() ?? "";
    const bio = data.get("bio")?.toString().trim() ?? "";
    const avatarUrl = data.get("avatarUrl")?.toString().trim() ?? "";

    if (!username) {
      return fail(400, { error: "Username is required" });
    }

    const client = authenticatedClient(ProfileService, locals.userId);

    try {
      await client.createProfile({ username, bio, avatarUrl });
    } catch {
      return fail(500, { error: "Failed to create profile" });
    }

    redirect(303, "/profile/me");
  },
};
