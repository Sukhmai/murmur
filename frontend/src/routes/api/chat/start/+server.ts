import { json, error } from "@sveltejs/kit";
import { authenticatedClient } from "$lib/server/rpc.js";
import { ChatService } from "$lib/gen/chat/v1/chat_pb.js";

export async function POST({ locals, request }) {
  if (!locals.userId) error(401, "Unauthorized");

  const { profileIds } = await request.json() as { profileIds: string[] };
  if (!profileIds || profileIds.length < 2) error(400, "at least two profileIds required");

  const client = authenticatedClient(ChatService, locals.userId);
  const res = await client.getOrCreateConversation({ profileIds });

  return json({ conversationId: res.conversation?.id ?? null });
}
