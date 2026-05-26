import { redirect, error } from "@sveltejs/kit";
import { createClient, transport, authenticatedClient } from "$lib/server/rpc.js";
import { UserService } from "$lib/gen/user/v1/user_pb.js";
import { createSession, SESSION_COOKIE } from "$lib/server/session.js";
import { getProvider } from "$lib/server/oauth.js";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ params, url, cookies, locals }) => {
  const provider = getProvider(params.provider);

  // CSRF check
  const storedState = cookies.get("oauth_state");
  const returnedState = url.searchParams.get("state");
  if (!storedState || storedState !== returnedState) {
    error(400, "OAuth state mismatch");
  }

  const code = url.searchParams.get("code");
  if (!code) error(400, "Missing authorization code");

  const codeVerifier = cookies.get("oauth_code_verifier");
  if (!codeVerifier) error(400, "Missing code verifier");

  // Exchange code for tokens and extract profile
  const tokens = await provider.validateAuthorizationCode(code, codeVerifier);
  const profile = await provider.getProfile(tokens);

  // Find-or-create, or attach to the current session if the user is already logged in.
  const existingUserId = locals.userId ?? undefined;
  const client = existingUserId
    ? authenticatedClient(UserService, existingUserId)
    : createClient(UserService, transport);

  const { userId } = await client.upsertOAuthUser({
    provider: params.provider,
    subject: profile.sub,
    profileJson: JSON.stringify(profile),
    existingUserId: existingUserId ?? "",
  });

  // Create (or refresh) session and redirect home
  const sessionId = await createSession(userId);

  cookies.delete("oauth_state", { path: "/" });
  cookies.delete("oauth_code_verifier", { path: "/" });
  cookies.set(SESSION_COOKIE.name, sessionId, { ...SESSION_COOKIE, path: "/" });

  redirect(302, "/");
};
