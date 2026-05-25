import { json } from "@sveltejs/kit";
import { createClient, transport } from "$lib/server/rpc.js";
import { UserService } from "$lib/gen/user/v1/user_pb.js";

const client = createClient(UserService, transport);

export async function POST() {
  const response = await client.beginRegistration({});
  return json({
    optionsJson: response.optionsJson,
    sessionToken: response.sessionToken,
  });
}
