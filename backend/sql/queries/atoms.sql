-- name: CreateAtom :one
INSERT INTO atoms (profile_id, text, resource_id, quoted_atom_id, layout)
VALUES ($1, $2, $3, $4, $5)
RETURNING *;

-- name: GetAtom :one
SELECT
  a.id,
  a.profile_id,
  a.text,
  a.quoted_atom_id,
  a.layout,
  a.created_at,
  a.edited_at,
  r.id       AS resource_id,
  r.url      AS resource_url,
  r.source   AS resource_source,
  r.metadata AS resource_metadata,
  r.fetched_at AS resource_fetched_at
FROM atoms a
LEFT JOIN resources r ON r.id = a.resource_id
WHERE a.id = $1;

-- name: ListAtomsByProfile :many
SELECT
  a.id,
  a.profile_id,
  a.text,
  a.quoted_atom_id,
  a.layout,
  a.created_at,
  a.edited_at,
  r.id       AS resource_id,
  r.url      AS resource_url,
  r.source   AS resource_source,
  r.metadata AS resource_metadata,
  r.fetched_at AS resource_fetched_at
FROM atoms a
LEFT JOIN resources r ON r.id = a.resource_id
WHERE a.profile_id = @profile_id
  AND (
    sqlc.narg('cursor_time')::timestamptz IS NULL
    OR (a.created_at, a.id) < (sqlc.narg('cursor_time')::timestamptz, sqlc.narg('cursor_id')::uuid)
  )
ORDER BY a.created_at DESC, a.id DESC
LIMIT @page_size;

-- name: DeleteAtom :exec
DELETE FROM atoms
WHERE id = $1 AND profile_id = $2;

-- name: UpdateAtomText :exec
UPDATE atoms
SET text = $2, edited_at = NOW()
WHERE id = $1 AND profile_id = $3;
