import { json } from "@sveltejs/kit";
import { createClient, transport } from "$lib/server/rpc.js";
import { UserService } from "$lib/gen/user/v1/user_pb.js";
import type { RequestHandler } from "./$types.js";

const client = createClient(UserService, transport);

export const POST: RequestHandler = async () => {
  const response = await client.beginLogin({});
  return json({ optionsJson: response.optionsJson, sessionToken: response.sessionToken });
};
