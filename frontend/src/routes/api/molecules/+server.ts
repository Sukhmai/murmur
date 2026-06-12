import { json, error } from "@sveltejs/kit";
import { authenticatedClient } from "$lib/server/rpc.js";
import { MoleculeService } from "$lib/gen/molecule/v1/molecule_pb.js";

export async function GET({ url, locals }) {
  if (!locals.userId) error(401, "Unauthorized");

  const profileId = url.searchParams.get("profileId");
  if (!profileId) error(400, "profileId is required");

  const client = authenticatedClient(MoleculeService, locals.userId);

  const res = await client.listMoleculesByProfile({
    profileId,
    cursorTime: url.searchParams.get("cursorTime") ?? "",
    cursorId: url.searchParams.get("cursorId") ?? "",
    pageSize: 10,
  });

  return json({ molecules: res.molecules, hasNextPage: res.hasNextPage });
}

export async function POST({ request, locals }) {
  if (!locals.userId) error(401, "Unauthorized");

  const body = await request.json();
  const { profileId, title, atomIds } = body as {
    profileId: string;
    title: string;
    atomIds: string[];
  };

  if (!profileId) error(400, "profileId is required");
  if (!title) error(400, "title is required");
  if (!Array.isArray(atomIds) || atomIds.length !== 4) error(400, "exactly 4 atomIds required");

  const client = authenticatedClient(MoleculeService, locals.userId);

  const res = await client.createMolecule({ profileId, title, atomIds });
  if (!res.molecule) error(500, "No molecule returned");

  return json({ molecule: res.molecule });
}
