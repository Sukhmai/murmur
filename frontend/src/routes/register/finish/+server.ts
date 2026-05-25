import { json, error } from "@sveltejs/kit";
import { createClient, transport } from "$lib/server/rpc.js";
import { UserService } from "$lib/gen/user/v1/user_pb.js";
import { createSession, SESSION_COOKIE } from "$lib/server/session.js";
import type { RequestHandler } from "./$types.js";

const client = createClient(UserService, transport);

export const POST: RequestHandler = async ({ request, cookies }) => {
  const { attestationJson, sessionToken } = await request.json();

  if (typeof attestationJson !== "string" || typeof sessionToken !== "string") {
    error(400, "Invalid request");
  }

  const response = await client.finishRegistration({ attestationJson, sessionToken });

  const sessionId = await createSession(response.userId);

  cookies.set(SESSION_COOKIE.name, sessionId, SESSION_COOKIE);

  return json({ userId: response.userId });
};
