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

export async function PATCH({ params, request, locals }) {
  if (!locals.userId) error(401, "Unauthorized");

  const body = await request.json();
  const { profileId, text } = body as { profileId: string; text: string };

  if (!profileId) error(400, "profileId is required");

  const client = authenticatedClient(AtomService, locals.userId);
  const res = await client.updateAtom({ atomId: params.id, profileId, text: text ?? "" });
  if (!res.atom) error(500, "No atom returned");

  return json({ atom: res.atom });
}

export async function DELETE({ params, request, locals }) {
  if (!locals.userId) error(401, "Unauthorized");

  const body = await request.json();
  const { profileId } = body as { profileId: string };

  if (!profileId) error(400, "profileId is required");

  const client = authenticatedClient(AtomService, locals.userId);
  await client.deleteAtom({ atomId: params.id, profileId });

  return json({});
}
