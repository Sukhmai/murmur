-- name: CreateProfile :one
INSERT INTO profiles (user_id, username, bio, avatar_url)
VALUES ($1, $2, $3, $4)
RETURNING *;

-- name: DeleteProfile :exec
DELETE FROM profiles
WHERE id = $1 AND user_id = $2;
