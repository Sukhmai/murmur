import { getSession, SESSION_COOKIE } from "$lib/server/session.js";
import type { Handle } from "@sveltejs/kit";

export const handle: Handle = async ({ event, resolve }) => {
  const sessionId = event.cookies.get(SESSION_COOKIE.name);
  event.locals.userId = sessionId ? await getSession(sessionId) : null;
  return resolve(event);
};
