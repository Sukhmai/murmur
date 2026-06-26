import { Google, Discord, Reddit, generateState, generateCodeVerifier, decodeIdToken } from "arctic";
import { env } from "$env/dynamic/private";
import { env as pubEnv } from "$env/dynamic/public";
import { error } from "@sveltejs/kit";

export { generateState, generateCodeVerifier };

export interface OAuthProfile {
  sub: string;
  email: string | null;
  name: string;
}

/**
 * Uniform interface for all OAuth providers regardless of whether they
 * support PKCE. The Arctic call differences are hidden inside each entry.
 */
interface OAuthProviderDef {
  /** Builds the provider's authorisation URL. */
  createAuthorizationUrl(state: string, codeVerifier: string): URL;
  /** Exchanges an authorisation code for tokens. */
  validateAuthorizationCode(code: string, codeVerifier: string): Promise<unknown>;
  /** Extracts a normalised profile from the provider's token response. */
  getProfile(tokens: unknown): Promise<OAuthProfile>;
}

/** Throws at startup if a required env var is missing. */
function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function callbackUrl(provider: string): string {
  const base = pubEnv.PUBLIC_APP_URL ?? "http://localhost:5173";
  return `${base}/auth/${provider}/callback`;
}

function makeGoogle() {
  return new Google(
    required("GOOGLE_CLIENT_ID", env.GOOGLE_CLIENT_ID),
    required("GOOGLE_CLIENT_SECRET", env.GOOGLE_CLIENT_SECRET),
    callbackUrl("google"),
  );
}

function makeDiscord() {
  return new Discord(
    required("DISCORD_CLIENT_ID", env.DISCORD_CLIENT_ID),
    required("DISCORD_CLIENT_SECRET", env.DISCORD_CLIENT_SECRET),
    callbackUrl("discord"),
  );
}

function makeReddit() {
  return new Reddit(
    required("REDDIT_CLIENT_ID", env.REDDIT_CLIENT_ID),
    required("REDDIT_CLIENT_SECRET", env.REDDIT_CLIENT_SECRET),
    callbackUrl("reddit"),
  );
}

const providers: Record<string, OAuthProviderDef> = {
  google: {
    createAuthorizationUrl: (state, codeVerifier) =>
      makeGoogle().createAuthorizationURL(state, codeVerifier, ["openid", "email", "profile"]),
    validateAuthorizationCode: (code, codeVerifier) =>
      makeGoogle().validateAuthorizationCode(code, codeVerifier),
    async getProfile(tokens) {
      const t = tokens as { idToken(): string };
      const claims = decodeIdToken(t.idToken()) as Record<string, unknown>;
      return {
        sub: claims["sub"] as string,
        email: (claims["email"] as string) ?? null,
        name: (claims["name"] as string) ?? "",
      };
    },
  },

  discord: {
    createAuthorizationUrl: (state, codeVerifier) =>
      makeDiscord().createAuthorizationURL(state, codeVerifier, ["identify", "email"]),
    validateAuthorizationCode: (code, codeVerifier) =>
      makeDiscord().validateAuthorizationCode(code, codeVerifier),
    async getProfile(tokens) {
      const t = tokens as { accessToken(): string };
      const resp = await fetch("https://discord.com/api/users/@me", {
        headers: { Authorization: `Bearer ${t.accessToken()}` },
      });
      if (!resp.ok) throw new Error(`Discord profile fetch failed: ${resp.status}`);
      const user = (await resp.json()) as Record<string, unknown>;
      return {
        sub: user["id"] as string,
        email: (user["email"] as string) ?? null,
        name: (user["username"] as string) ?? "",
      };
    },
  },

  reddit: {
    // Reddit does not support PKCE — codeVerifier is ignored.
    createAuthorizationUrl: (state, _codeVerifier) =>
      makeReddit().createAuthorizationURL(state, ["identity"]),
    validateAuthorizationCode: (code, _codeVerifier) =>
      makeReddit().validateAuthorizationCode(code),
    async getProfile(tokens) {
      const t = tokens as { accessToken(): string };
      const resp = await fetch("https://oauth.reddit.com/api/v1/me", {
        headers: {
          Authorization: `Bearer ${t.accessToken()}`,
          "User-Agent": "take-app/1.0",
        },
      });
      if (!resp.ok) throw new Error(`Reddit profile fetch failed: ${resp.status}`);
      const user = (await resp.json()) as Record<string, unknown>;
      return {
        sub: user["id"] as string,
        email: null, // Reddit does not expose email via OAuth
        name: (user["name"] as string) ?? "",
      };
    },
  },
};

/** Returns the provider definition or throws a 404. */
export function getProvider(name: string): OAuthProviderDef {
  const provider = providers[name];
  if (!provider) error(404, `Unknown OAuth provider: ${name}`);
  return provider;
}
