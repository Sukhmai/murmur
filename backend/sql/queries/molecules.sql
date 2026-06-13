-- name: CreateMolecule :one
INSERT INTO molecules (profile_id, title, atom_1, atom_2, atom_3, atom_4)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING *;

-- name: ListMoleculesByProfile :many
SELECT
  m.id,
  m.profile_id,
  m.title,
  m.created_at,

  a1.id         AS atom1_id,
  a1.profile_id AS atom1_profile_id,
  a1.text       AS atom1_text,
  a1.layout     AS atom1_layout,
  a1.created_at AS atom1_created_at,
  a1.edited_at  AS atom1_edited_at,
  r1.id         AS atom1_resource_id,
  r1.url        AS atom1_resource_url,
  r1.source     AS atom1_resource_source,
  r1.metadata   AS atom1_resource_metadata,
  r1.fetched_at AS atom1_resource_fetched_at,

  a2.id         AS atom2_id,
  a2.profile_id AS atom2_profile_id,
  a2.text       AS atom2_text,
  a2.layout     AS atom2_layout,
  a2.created_at AS atom2_created_at,
  a2.edited_at  AS atom2_edited_at,
  r2.id         AS atom2_resource_id,
  r2.url        AS atom2_resource_url,
  r2.source     AS atom2_resource_source,
  r2.metadata   AS atom2_resource_metadata,
  r2.fetched_at AS atom2_resource_fetched_at,

  a3.id         AS atom3_id,
  a3.profile_id AS atom3_profile_id,
  a3.text       AS atom3_text,
  a3.layout     AS atom3_layout,
  a3.created_at AS atom3_created_at,
  a3.edited_at  AS atom3_edited_at,
  r3.id         AS atom3_resource_id,
  r3.url        AS atom3_resource_url,
  r3.source     AS atom3_resource_source,
  r3.metadata   AS atom3_resource_metadata,
  r3.fetched_at AS atom3_resource_fetched_at,

  a4.id         AS atom4_id,
  a4.profile_id AS atom4_profile_id,
  a4.text       AS atom4_text,
  a4.layout     AS atom4_layout,
  a4.created_at AS atom4_created_at,
  a4.edited_at  AS atom4_edited_at,
  r4.id         AS atom4_resource_id,
  r4.url        AS atom4_resource_url,
  r4.source     AS atom4_resource_source,
  r4.metadata   AS atom4_resource_metadata,
  r4.fetched_at AS atom4_resource_fetched_at

FROM molecules m
JOIN atoms a1 ON a1.id = m.atom_1
LEFT JOIN resources r1 ON r1.id = a1.resource_id
JOIN atoms a2 ON a2.id = m.atom_2
LEFT JOIN resources r2 ON r2.id = a2.resource_id
JOIN atoms a3 ON a3.id = m.atom_3
LEFT JOIN resources r3 ON r3.id = a3.resource_id
JOIN atoms a4 ON a4.id = m.atom_4
LEFT JOIN resources r4 ON r4.id = a4.resource_id

WHERE m.profile_id = @profile_id
  AND (
    sqlc.narg('cursor_time')::timestamptz IS NULL
    OR (m.created_at, m.id) < (sqlc.narg('cursor_time')::timestamptz, sqlc.narg('cursor_id')::uuid)
  )
ORDER BY m.created_at DESC, m.id DESC
LIMIT @page_size;

-- name: GetMolecule :one
SELECT
  m.id,
  m.profile_id,
  m.title,
  m.created_at,

  a1.id         AS atom1_id,
  a1.profile_id AS atom1_profile_id,
  a1.text       AS atom1_text,
  a1.layout     AS atom1_layout,
  a1.created_at AS atom1_created_at,
  a1.edited_at  AS atom1_edited_at,
  r1.id         AS atom1_resource_id,
  r1.url        AS atom1_resource_url,
  r1.source     AS atom1_resource_source,
  r1.metadata   AS atom1_resource_metadata,
  r1.fetched_at AS atom1_resource_fetched_at,

  a2.id         AS atom2_id,
  a2.profile_id AS atom2_profile_id,
  a2.text       AS atom2_text,
  a2.layout     AS atom2_layout,
  a2.created_at AS atom2_created_at,
  a2.edited_at  AS atom2_edited_at,
  r2.id         AS atom2_resource_id,
  r2.url        AS atom2_resource_url,
  r2.source     AS atom2_resource_source,
  r2.metadata   AS atom2_resource_metadata,
  r2.fetched_at AS atom2_resource_fetched_at,

  a3.id         AS atom3_id,
  a3.profile_id AS atom3_profile_id,
  a3.text       AS atom3_text,
  a3.layout     AS atom3_layout,
  a3.created_at AS atom3_created_at,
  a3.edited_at  AS atom3_edited_at,
  r3.id         AS atom3_resource_id,
  r3.url        AS atom3_resource_url,
  r3.source     AS atom3_resource_source,
  r3.metadata   AS atom3_resource_metadata,
  r3.fetched_at AS atom3_resource_fetched_at,

  a4.id         AS atom4_id,
  a4.profile_id AS atom4_profile_id,
  a4.text       AS atom4_text,
  a4.layout     AS atom4_layout,
  a4.created_at AS atom4_created_at,
  a4.edited_at  AS atom4_edited_at,
  r4.id         AS atom4_resource_id,
  r4.url        AS atom4_resource_url,
  r4.source     AS atom4_resource_source,
  r4.metadata   AS atom4_resource_metadata,
  r4.fetched_at AS atom4_resource_fetched_at

FROM molecules m
JOIN atoms a1 ON a1.id = m.atom_1
LEFT JOIN resources r1 ON r1.id = a1.resource_id
JOIN atoms a2 ON a2.id = m.atom_2
LEFT JOIN resources r2 ON r2.id = a2.resource_id
JOIN atoms a3 ON a3.id = m.atom_3
LEFT JOIN resources r3 ON r3.id = a3.resource_id
JOIN atoms a4 ON a4.id = m.atom_4
LEFT JOIN resources r4 ON r4.id = a4.resource_id

WHERE m.id = $1;

-- name: DeleteMolecule :exec
DELETE FROM molecules
WHERE id = $1 AND profile_id = $2;
