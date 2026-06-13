package api

import (
	"context"
	"errors"

	"connectrpc.com/connect"
	"github.com/sukhmai/take/internal/apiutil"
	"github.com/sukhmai/take/internal/auth"
	"github.com/sukhmai/take/internal/db"
	mapv1 "github.com/sukhmai/take/internal/gen/map/v1"
	"github.com/sukhmai/take/internal/gen/map/v1/mapv1connect"
)

type MapHandler struct {
	db *db.Queries
}

var _ mapv1connect.MapServiceHandler = (*MapHandler)(nil)

// GetProfileMap returns every placement on a profile's slot map, each hydrated
// with its atom or molecule so the frontend can render the whole map in one call.
// Readable by anyone (the map is part of the public profile view).
func (h *MapHandler) GetProfileMap(ctx context.Context, req *connect.Request[mapv1.GetProfileMapRequest]) (*connect.Response[mapv1.GetProfileMapResponse], error) {
	if req.Msg.ProfileId == "" {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("profile_id is required"))
	}

	profileID, err := apiutil.ParseUUID(req.Msg.ProfileId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid profile_id"))
	}

	rows, err := h.db.ListPlacementsByProfile(ctx, profileID)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	placements := make([]*mapv1.Placement, 0, len(rows))
	for _, row := range rows {
		p, err := h.hydratePlacement(ctx, row)
		if err != nil {
			return nil, err
		}
		placements = append(placements, p)
	}

	return connect.NewResponse(&mapv1.GetProfileMapResponse{Placements: placements}), nil
}

// PlaceItem persists one placement onto the authenticated owner's map. Geometry
// (fit/overlap) is enforced client-side; the backend only stores coordinates.
func (h *MapHandler) PlaceItem(ctx context.Context, req *connect.Request[mapv1.PlaceItemRequest]) (*connect.Response[mapv1.PlaceItemResponse], error) {
	userID, err := auth.RequiredUserID(ctx)
	if err != nil {
		return nil, err
	}

	if req.Msg.Kind != "atom" && req.Msg.Kind != "molecule" {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("kind must be 'atom' or 'molecule'"))
	}

	profileID, err := apiutil.ParseUUID(req.Msg.ProfileId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid profile_id"))
	}

	refID, err := apiutil.ParseUUID(req.Msg.RefId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid ref_id"))
	}

	profile, err := h.db.GetProfileByID(ctx, profileID)
	if err != nil {
		return nil, connect.NewError(connect.CodeNotFound, errors.New("profile not found"))
	}
	if profile.UserID != userID {
		return nil, connect.NewError(connect.CodePermissionDenied, errors.New("profile does not belong to authenticated user"))
	}

	row, err := h.db.CreatePlacement(ctx, db.CreatePlacementParams{
		ProfileID: profileID,
		Kind:      req.Msg.Kind,
		RefID:     refID,
		GridRow:   req.Msg.GridRow,
		GridCol:   req.Msg.GridCol,
		GridW:     req.Msg.GridW,
		GridH:     req.Msg.GridH,
	})
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	placement, err := h.hydratePlacement(ctx, row)
	if err != nil {
		return nil, err
	}

	return connect.NewResponse(&mapv1.PlaceItemResponse{Placement: placement}), nil
}

// hydratePlacement turns a stored placement row into a proto Placement with its
// referenced atom or molecule embedded.
func (h *MapHandler) hydratePlacement(ctx context.Context, row *db.MapPlacement) (*mapv1.Placement, error) {
	p := &mapv1.Placement{
		Id:        row.ID.String(),
		ProfileId: row.ProfileID.String(),
		Kind:      row.Kind,
		RefId:     row.RefID.String(),
		GridRow:   row.GridRow,
		GridCol:   row.GridCol,
		GridW:     row.GridW,
		GridH:     row.GridH,
	}

	switch row.Kind {
	case "atom":
		atomRow, err := h.db.GetAtom(ctx, row.RefID)
		if err != nil {
			return nil, connect.NewError(connect.CodeInternal, err)
		}
		p.Item = &mapv1.Placement_Atom{Atom: atomRowToProto(atomRow)}
	case "molecule":
		molRow, err := h.db.GetMolecule(ctx, row.RefID)
		if err != nil {
			return nil, connect.NewError(connect.CodeInternal, err)
		}
		p.Item = &mapv1.Placement_Molecule{Molecule: getMoleculeRowToProto(molRow)}
	default:
		return nil, connect.NewError(connect.CodeInternal, errors.New("unknown placement kind"))
	}

	return p, nil
}
