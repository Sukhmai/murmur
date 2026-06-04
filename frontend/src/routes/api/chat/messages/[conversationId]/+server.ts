import { json, error } from "@sveltejs/kit";
import { authenticatedClient } from "$lib/server/rpc.js";
import { ChatService } from "$lib/gen/chat/v1/chat_pb.js";

export async function GET({ locals, params, url }) {
  if (!locals.userId) error(401, "Unauthorized");

  const profileId = url.searchParams.get("profileId");
  if (!profileId) error(400, "profileId required");

  const cursorTime = url.searchParams.get("cursorTime") ?? undefined;
  const cursorId = url.searchParams.get("cursorId") ?? undefined;

  const client = authenticatedClient(ChatService, locals.userId);
  const res = await client.listMessages({
    profileId,
    conversationId: params.conversationId,
    pageSize: 50,
    cursorTime,
    cursorId,
  });

  return json({ messages: res.messages, hasNextPage: res.hasNextPage });
}

export async function POST({ locals, params, request }) {
  if (!locals.userId) error(401, "Unauthorized");

  const { profileId, body } = await request.json() as { profileId: string; body: string };
  if (!profileId || !body) error(400, "profileId and body required");

  const client = authenticatedClient(ChatService, locals.userId);
  const res = await client.sendMessage({
    profileId,
    conversationId: params.conversationId,
    body,
  });

  return json({ message: res.message });
}
