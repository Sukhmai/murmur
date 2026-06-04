import { json, error } from "@sveltejs/kit";
import { authenticatedClient } from "$lib/server/rpc.js";
import { ChatService } from "$lib/gen/chat/v1/chat_pb.js";
import { ProfileService } from "$lib/gen/profile/v1/profile_pb.js";

export async function GET({ locals, url }) {
  if (!locals.userId) error(401, "Unauthorized");

  const profileId = url.searchParams.get("profileId");
  if (!profileId) error(400, "profileId required");

  const chatClient = authenticatedClient(ChatService, locals.userId);
  const profileClient = authenticatedClient(ProfileService, locals.userId);

  const { conversations } = await chatClient.listConversations({ profileId });

  const results = await Promise.all(
    conversations.map(async (conv) => {
      const otherProfileId = conv.profileIds.find((id) => id !== profileId);
      let otherProfile: { id: string; username: string; avatarUrl: string } | null = null;
      if (otherProfileId) {
        try {
          const { profile } = await profileClient.getProfile({ profileId: otherProfileId });
          if (profile) {
            otherProfile = { id: profile.id, username: profile.username, avatarUrl: profile.avatarUrl };
          }
        } catch {
          // non-fatal
        }
      }
      return { id: conv.id, name: conv.name, profileIds: conv.profileIds, otherProfile };
    })
  );

  return json({ conversations: results });
}
