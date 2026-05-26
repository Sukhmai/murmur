-- name: CreateCredential :one
INSERT INTO credentials (user_id, type, credential_data)
VALUES ($1, $2, $3)
RETURNING *;

-- name: GetCredentialsByUserID :many
SELECT * FROM credentials
WHERE user_id = $1;

-- name: DeleteCredentialsByUserID :exec
DELETE FROM credentials
WHERE user_id = $1;

-- name: GetCredentialByTypeAndSub :one
SELECT * FROM credentials
WHERE type = sqlc.arg(cred_type)::credential_type
  AND credential_data->>'sub' = sqlc.arg(sub)::text;
