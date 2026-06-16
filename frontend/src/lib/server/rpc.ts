import { createClient } from "@connectrpc/connect";
import type { DescService } from "@bufbuild/protobuf";
import { createConnectTransport } from "@connectrpc/connect-web";
import { env } from "$env/dynamic/private";
import { mintToken } from "./jwt.js";

const baseUrl = env.API_BASE_URL ?? "http://localhost:8080";

/** Unauthenticated transport — for login and registration RPCs. */
export const transport = createConnectTransport({ baseUrl });

/**
 * Returns an RPC client with a signed JWT attached to every request.
 * Pass locals.userId from the SvelteKit handle hook.
 */
export function authenticatedClient<T extends DescService>(
  service: T,
  userId: string
) {
  const authedTransport = createConnectTransport({
    baseUrl,
    interceptors: [
      (next) => async (req) => {
        const token = await mintToken(userId);
        req.header.set("Authorization", `Bearer ${token}`);
        return next(req);
      },
    ],
  });
  return createClient(service, authedTransport);
}

/** Returns an authenticated client when userId is provided, unauthenticated otherwise. */
export function clientFor<T extends DescService>(service: T, userId: string | undefined) {
  if (userId) return authenticatedClient(service, userId);
  return createClient(service, transport);
}

export { createClient };
