import { redirect } from "@sveltejs/kit";
import { authenticatedClient } from "$lib/server/rpc.js";
import { HelloService } from "$lib/gen/hello/v1/hello_pb.js";

export async function load({ locals }) {
  if (!locals.userId) redirect(303, "/login");

  const client = authenticatedClient(HelloService, locals.userId);
  const response = await client.sayHello({ name: "world" });
  return { message: response.message, userId: locals.userId };
}
