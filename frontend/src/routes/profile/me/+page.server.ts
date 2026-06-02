import { error } from "@sveltejs/kit";
import { authenticatedClient } from "$lib/server/rpc.js";
import { AtomService } from "$lib/gen/atom/v1/atom_pb.js";
import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";
import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";

export async function load({ locals, parent }) {
  if (!locals.userId) error(401, "Unauthorized");

  const { profiles, activeProfileId } = await parent();

  const profile =
    (profiles as Profile[]).find((p) => p.id === activeProfileId) ??
    (profiles as Profile[])[0] ??
    null;

  if (!profile) error(404, "No profile found");

  const atomClient = authenticatedClient(AtomService, locals.userId);
  let atoms: Atom[] = [];
  try {
    const res = await atomClient.listAtomsByProfile({ profileId: profile.id, pageSize: 20 });
    atoms = res.atoms;
    console.log(atoms)
  } catch {
    // Non-fatal
  }

  // /profile/me is always the active profile — both flags are true by definition
  return { profile, atoms, isOwner: true, isActiveProfile: true };
}
