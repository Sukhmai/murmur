-- name: UpsertResource :one
INSERT INTO resources (url, source)
VALUES ($1, $2)
ON CONFLICT (url) DO UPDATE SET url = EXCLUDED.url
RETURNING *;

-- name: GetResourceByID :one
SELECT * FROM resources
WHERE id = $1;

-- name: UpdateResourceMetadata :one
UPDATE resources
SET metadata = $2, fetched_at = NOW()
WHERE id = $1
RETURNING *;
