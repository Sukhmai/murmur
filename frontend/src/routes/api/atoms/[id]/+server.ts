import { json, error } from "@sveltejs/kit";
import { authenticatedClient } from "$lib/server/rpc.js";
import { AtomService } from "$lib/gen/atom/v1/atom_pb.js";

export async function GET({ params, locals }) {
  if (!locals.userId) error(401, "Unauthorized");

  const client = authenticatedClient(AtomService, locals.userId);
  const res = await client.getAtom({ atomId: params.id });
  if (!res.atom) error(404, "Not found");

  return json({ atom: res.atom });
}
