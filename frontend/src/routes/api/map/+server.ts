import { json, error } from "@sveltejs/kit";
import { authenticatedClient } from "$lib/server/rpc.js";
import { MapService } from "$lib/gen/map/v1/map_pb.js";

export async function POST({ request, locals }) {
  if (!locals.userId) error(401, "Unauthorized");

  const body = await request.json();
  const { profileId, refId, gridRow, gridCol, gridW, gridH } = body as {
    profileId: string;
    refId: string;
    gridRow: number;
    gridCol: number;
    gridW: number;
    gridH: number;
  };

  if (!profileId) error(400, "profileId is required");
  if (!refId) error(400, "refId is required");

  const client = authenticatedClient(MapService, locals.userId);

  const res = await client.placeItem({ profileId, refId, gridRow, gridCol, gridW, gridH });
  if (!res.placement) error(500, "No placement returned");

  return json({ placement: res.placement });
}
