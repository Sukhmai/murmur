import { authenticatedClient } from "$lib/server/rpc.js";
import { AtomService } from "$lib/gen/atom/v1/atom_pb.js";
import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";

export async function loadProfileAtoms(
  userId: string,
  profileId: string,
  opts: { cursorTime?: string; cursorId?: string; pageSize?: number } = {}
): Promise<{ atoms: Atom[]; hasNextPage: boolean }> {
  const client = authenticatedClient(AtomService, userId);
  try {
    const res = await client.listAtomsByProfile({
      profileId,
      pageSize: opts.pageSize ?? 20,
      cursorTime: opts.cursorTime,
      cursorId: opts.cursorId,
    });
    return { atoms: res.atoms, hasNextPage: res.hasNextPage };
  } catch {
    return { atoms: [], hasNextPage: false };
  }
}
