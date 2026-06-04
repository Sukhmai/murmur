import { error } from "@sveltejs/kit";
import { authenticatedClient } from "$lib/server/rpc.js";
import { ChatService } from "$lib/gen/chat/v1/chat_pb.js";

export async function GET({ locals, params, url }) {
  if (!locals.userId) error(401, "Unauthorized");

  const profileId = url.searchParams.get("profileId");
  if (!profileId) error(400, "profileId required");

  const client = authenticatedClient(ChatService, locals.userId);
  const stream = client.watchConversation({
    profileId,
    conversationId: params.conversationId,
  });

  const encoder = new TextEncoder();
  const readable = new ReadableStream({
    async start(controller) {
      try {
        for await (const res of stream) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(res.message)}\n\n`));
        }
      } catch {
        // client disconnected or stream ended
      }
      controller.close();
    },
  });

  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
