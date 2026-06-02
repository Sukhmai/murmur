import { json, error } from "@sveltejs/kit";
import { authenticatedClient } from "$lib/server/rpc.js";
import { AtomService } from "$lib/gen/atom/v1/atom_pb.js";

export async function POST({ request, locals }) {
  if (!locals.userId) error(401, "Unauthorized");

  const body = await request.json();
  const { profileId, url, text, layout } = body as {
    profileId: string;
    url?: string;
    text?: string;
    layout?: string;
  };

  if (!profileId) error(400, "profileId is required");
  if (!url && !text) error(400, "url or text is required");

  const client = authenticatedClient(AtomService, locals.userId);

  const reqMsg: Parameters<typeof client.createAtom>[0] = {
    profileId,
    text: text ?? "",
    layout: layout ?? "compact",
    source: url ? { case: "resourceUrl" as const, value: url } : { case: undefined },
  };

  const res = await client.createAtom(reqMsg);
  if (!res.atom) error(500, "No atom returned");

  return json({ atom: res.atom });
}
