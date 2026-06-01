import { json, error } from "@sveltejs/kit";
import { authenticatedClient } from "$lib/server/rpc.js";
import { ProfileService } from "$lib/gen/profile/v1/profile_pb.js";
import { ACTIVE_PROFILE_COOKIE } from "$lib/server/session.js";

export async function POST({ request, locals, cookies }) {
  if (!locals.userId) error(401, "Unauthorized");

  const { profileId } = await request.json();
  if (!profileId || typeof profileId !== "string") {
    error(400, "profileId is required");
  }

  // Verify the profile belongs to this user before trusting the cookie
  const client = authenticatedClient(ProfileService, locals.userId);
  const res = await client.listProfiles({});
  const match = res.profiles.find((p) => p.id === profileId);
  if (!match) error(403, "Profile not found");

  cookies.set(ACTIVE_PROFILE_COOKIE, profileId, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
  });

  return json({ ok: true });
}
