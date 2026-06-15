-- name: CreatePlacement :one
INSERT INTO map_placements (profile_id, kind, ref_id, grid_row, grid_col, grid_w, grid_h)
VALUES ($1, $2, $3, $4, $5, $6, $7)
RETURNING *;

-- name: ListPlacementsByProfile :many
SELECT *
FROM map_placements
WHERE profile_id = @profile_id
ORDER BY created_at ASC;

-- name: DeletePlacementsByRefId :exec
DELETE FROM map_placements WHERE ref_id = $1 AND kind = $2;
