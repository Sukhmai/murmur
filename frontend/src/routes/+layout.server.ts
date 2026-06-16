import { authenticatedClient, clientFor } from "$lib/server/rpc.js";
import { ProfileService } from "$lib/gen/profile/v1/profile_pb.js";
import { AtomService } from "$lib/gen/atom/v1/atom_pb.js";
import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";
import { ACTIVE_PROFILE_COOKIE } from "$lib/server/session.js";
import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";

export async function load({ locals, cookies, url }) {
  let initialPaneAtom: Atom | null = null;
  const paneId = url.searchParams.get("p");
  if (paneId && url.searchParams.get("pt") === "atom") {
    try {
      const atomClient = clientFor(AtomService, locals.userId ?? undefined);
      const res = await atomClient.getAtom({ atomId: paneId });
      initialPaneAtom = res.atom ?? null;
    } catch {
      // Non-fatal: open pane empty rather than crash
    }
  }

  if (!locals.userId) {
    return { profiles: [] as Profile[], activeProfileId: null, isLoggedIn: false, initialPaneAtom };
  }

  const client = authenticatedClient(ProfileService, locals.userId);
  let profiles: Profile[] = [];

  try {
    const res = await client.listProfiles({});
    profiles = res.profiles;
  } catch {
    // Non-fatal: render the shell without profiles rather than crashing
    return { profiles: [] as Profile[], activeProfileId: null, initialPaneAtom };
  }

  const cookieValue = cookies.get(ACTIVE_PROFILE_COOKIE);
  const activeProfileId =
    profiles.find((p) => p.id === cookieValue)?.id ?? profiles[0]?.id ?? null;

  return { profiles, activeProfileId, isLoggedIn: true, initialPaneAtom };
}
