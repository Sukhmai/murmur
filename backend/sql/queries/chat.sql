-- name: CreateConversation :one
INSERT INTO conversations (name)
VALUES ($1)
RETURNING *;

-- name: AddParticipants :exec
INSERT INTO conversation_participants (conversation_id, profile_id)
SELECT @conversation_id::uuid, unnest(@profile_ids::uuid[]);

-- name: GetConversationParticipants :many
SELECT profile_id FROM conversation_participants
WHERE conversation_id = $1;

-- name: IsParticipant :one
SELECT EXISTS (
    SELECT 1 FROM conversation_participants
    WHERE conversation_id = $1 AND profile_id = $2
) AS is_participant;

-- name: FindConversationByParticipants :one
-- Finds a conversation whose participant set exactly matches the given IDs.
SELECT cp.conversation_id
FROM conversation_participants cp
WHERE cp.profile_id = ANY(@profile_ids::uuid[])
GROUP BY cp.conversation_id
HAVING COUNT(*) = cardinality(@profile_ids::uuid[])
   AND (SELECT COUNT(*) FROM conversation_participants cp2 WHERE cp2.conversation_id = cp.conversation_id) = cardinality(@profile_ids::uuid[])
LIMIT 1;

-- name: CreateMessage :one
INSERT INTO messages (conversation_id, sender_id, body)
VALUES ($1, $2, $3)
RETURNING *;

-- name: ListMessages :many
SELECT * FROM messages
WHERE conversation_id = @conversation_id
  AND (
    sqlc.narg('cursor_time')::timestamptz IS NULL
    OR (created_at, id) < (sqlc.narg('cursor_time')::timestamptz, sqlc.narg('cursor_id')::uuid)
  )
ORDER BY created_at DESC, id DESC
LIMIT @page_size;

-- name: ListConversationsByProfile :many
SELECT c.id, c.name, c.created_at
FROM conversations c
JOIN conversation_participants cp ON cp.conversation_id = c.id
WHERE cp.profile_id = $1
ORDER BY c.created_at DESC;

-- name: GetParticipantsForConversations :many
SELECT conversation_id, profile_id FROM conversation_participants
WHERE conversation_id = ANY($1::uuid[]);
