-- name: CreateProfile :one
INSERT INTO profiles (user_id, username, bio, avatar_url)
VALUES ($1, $2, $3, $4)
RETURNING *;

-- name: GetProfileByID :one
SELECT * FROM profiles WHERE id = $1;

-- name: GetProfileByUsername :one
SELECT * FROM profiles WHERE username = $1;

-- name: DeleteProfile :exec
DELETE FROM profiles
WHERE id = $1 AND user_id = $2;

-- name: ListProfilesByUserID :many
SELECT * FROM profiles WHERE user_id = $1 ORDER BY created_at ASC;
