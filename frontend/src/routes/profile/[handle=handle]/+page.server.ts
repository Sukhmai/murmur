import { error } from "@sveltejs/kit";
import { authenticatedClient } from "$lib/server/rpc.js";
import { ProfileService } from "$lib/gen/profile/v1/profile_pb.js";
import { AtomService } from "$lib/gen/atom/v1/atom_pb.js";
import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";
import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";

export async function load({ params, locals, parent }) {
  if (!locals.userId) error(401, "Unauthorized");

  // params.handle is "@username" — strip the sigil to get the bare username
  const username = params.handle.slice(1);

  const { profiles, activeProfileId } = await parent();

  const profileClient = authenticatedClient(ProfileService, locals.userId);

  let profile: Profile;
  try {
    const res = await profileClient.getProfileByUsername({ username });
    if (!res.profile) error(404, "Profile not found");
    profile = res.profile;
  } catch {
    error(404, "Profile not found");
  }

  const atomClient = authenticatedClient(AtomService, locals.userId);
  let atoms: Atom[] = [];
  try {
    const res = await atomClient.listAtomsByProfile({ profileId: profile.id, pageSize: 20 });
    atoms = res.atoms;
  } catch {
    // Non-fatal
  }

  const isOwner = (profiles as Profile[]).some((p) => p.id === profile.id);
  const isActiveProfile = activeProfileId === profile.id;

  return { profile, atoms, isOwner, isActiveProfile };
}
