import { authenticatedClient } from "$lib/server/rpc.js";
import { MoleculeService } from "$lib/gen/molecule/v1/molecule_pb.js";
import type { Molecule } from "$lib/gen/molecule/v1/molecule_pb.js";

export async function loadProfileMolecules(
  userId: string,
  profileId: string,
  opts: { cursorTime?: string; cursorId?: string; pageSize?: number } = {}
): Promise<{ molecules: Molecule[]; hasNextPage: boolean }> {
  const client = authenticatedClient(MoleculeService, userId);
  try {
    const res = await client.listMoleculesByProfile({
      profileId,
      pageSize: opts.pageSize ?? 10,
      cursorTime: opts.cursorTime ?? "",
      cursorId: opts.cursorId ?? "",
    });
    return { molecules: res.molecules, hasNextPage: res.hasNextPage };
  } catch {
    return { molecules: [], hasNextPage: false };
  }
}
