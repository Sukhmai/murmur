package api

import (
	"context"
	"errors"
	"time"

	"connectrpc.com/connect"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/sukhmai/take/internal/apiutil"
	"github.com/sukhmai/take/internal/auth"
	"github.com/sukhmai/take/internal/db"
	atomv1 "github.com/sukhmai/take/internal/gen/atom/v1"
	moleculev1 "github.com/sukhmai/take/internal/gen/molecule/v1"
	"github.com/sukhmai/take/internal/gen/molecule/v1/moleculev1connect"
)

type MoleculeHandler struct {
	db *db.Queries
}

const DEFAULT_MOLECULE_PAGE_SIZE = 10

var _ moleculev1connect.MoleculeServiceHandler = (*MoleculeHandler)(nil)

func (h *MoleculeHandler) CreateMolecule(ctx context.Context, req *connect.Request[moleculev1.CreateMoleculeRequest]) (*connect.Response[moleculev1.CreateMoleculeResponse], error) {
	userID, err := auth.RequiredUserID(ctx)
	if err != nil {
		return nil, err
	}

	if req.Msg.ProfileId == "" {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("profile_id is required"))
	}
	if req.Msg.Title == "" {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("title is required"))
	}
	if len(req.Msg.AtomIds) != 4 {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("exactly 4 atom_ids required"))
	}

	profileID, err := apiutil.ParseUUID(req.Msg.ProfileId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid profile_id"))
	}

	profile, err := h.db.GetProfileByID(ctx, profileID)
	if err != nil {
		return nil, connect.NewError(connect.CodeNotFound, errors.New("profile not found"))
	}
	if profile.UserID != userID {
		return nil, connect.NewError(connect.CodePermissionDenied, errors.New("profile does not belong to authenticated user"))
	}

	var atomIDs [4]pgtype.UUID
	for i, rawID := range req.Msg.AtomIds {
		atomIDs[i], err = apiutil.ParseUUID(rawID)
		if err != nil {
			return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid atom_id"))
		}
	}

	mol, err := h.db.CreateMolecule(ctx, db.CreateMoleculeParams{
		ProfileID: profileID,
		Title:     req.Msg.Title,
		Atom1:     atomIDs[0],
		Atom2:     atomIDs[1],
		Atom3:     atomIDs[2],
		Atom4:     atomIDs[3],
	})
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	// Fetch the 4 atoms to return a fully expanded Molecule.
	atoms := make([]*atomv1.Atom, 4)
	for i, id := range [4]pgtype.UUID{mol.Atom1, mol.Atom2, mol.Atom3, mol.Atom4} {
		row, err := h.db.GetAtom(ctx, id)
		if err != nil {
			return nil, connect.NewError(connect.CodeInternal, err)
		}
		atoms[i] = atomRowToProto(row)
	}

	return connect.NewResponse(&moleculev1.CreateMoleculeResponse{
		Molecule: &moleculev1.Molecule{
			Id:        mol.ID.String(),
			ProfileId: mol.ProfileID.String(),
			Title:     mol.Title,
			Atoms:     atoms,
			CreatedAt: mol.CreatedAt.Time.UTC().Format("2006-01-02T15:04:05Z"),
		},
	}), nil
}

func (h *MoleculeHandler) ListMoleculesByProfile(ctx context.Context, req *connect.Request[moleculev1.ListMoleculesByProfileRequest]) (*connect.Response[moleculev1.ListMoleculesByProfileResponse], error) {
	if req.Msg.ProfileId == "" {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("profile_id is required"))
	}

	profileID, err := apiutil.ParseUUID(req.Msg.ProfileId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid profile_id"))
	}

	pageSize := req.Msg.PageSize
	if pageSize <= 0 {
		pageSize = DEFAULT_MOLECULE_PAGE_SIZE
	}

	params := db.ListMoleculesByProfileParams{
		ProfileID: profileID,
		PageSize:  pageSize + 1,
	}

	if req.Msg.CursorTime != "" && req.Msg.CursorId != "" {
		t, err := time.Parse(time.RFC3339, req.Msg.CursorTime)
		if err != nil {
			return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid cursor_time"))
		}
		params.CursorTime = pgtype.Timestamptz{Time: t, Valid: true}

		cursorID, err := apiutil.ParseUUID(req.Msg.CursorId)
		if err != nil {
			return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid cursor_id"))
		}
		params.CursorID = cursorID
	}

	rows, err := h.db.ListMoleculesByProfile(ctx, params)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	hasNextPage := len(rows) > int(pageSize)
	if hasNextPage {
		rows = rows[:pageSize]
	}

	molecules := make([]*moleculev1.Molecule, len(rows))
	for i, row := range rows {
		molecules[i] = moleculeRowToProto(row)
	}

	return connect.NewResponse(&moleculev1.ListMoleculesByProfileResponse{
		Molecules:   molecules,
		HasNextPage: hasNextPage,
	}), nil
}

func (h *MoleculeHandler) DeleteMolecule(ctx context.Context, req *connect.Request[moleculev1.DeleteMoleculeRequest]) (*connect.Response[moleculev1.DeleteMoleculeResponse], error) {
	userID, err := auth.RequiredUserID(ctx)
	if err != nil {
		return nil, err
	}

	moleculeID, err := apiutil.ParseUUID(req.Msg.MoleculeId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid molecule_id"))
	}

	profileID, err := apiutil.ParseUUID(req.Msg.ProfileId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid profile_id"))
	}

	profile, err := h.db.GetProfileByID(ctx, profileID)
	if err != nil {
		return nil, connect.NewError(connect.CodeNotFound, errors.New("profile not found"))
	}
	if profile.UserID != userID {
		return nil, connect.NewError(connect.CodePermissionDenied, errors.New("profile does not belong to authenticated user"))
	}

	if err := h.db.DeleteMolecule(ctx, db.DeleteMoleculeParams{
		ID:        moleculeID,
		ProfileID: profileID,
	}); err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&moleculev1.DeleteMoleculeResponse{}), nil
}

func moleculeRowToProto(row *db.ListMoleculesByProfileRow) *moleculev1.Molecule {
	return &moleculev1.Molecule{
		Id:        row.ID.String(),
		ProfileId: row.ProfileID.String(),
		Title:     row.Title,
		CreatedAt: row.CreatedAt.Time.UTC().Format("2006-01-02T15:04:05Z"),
		Atoms: []*atomv1.Atom{
			moleculeSlotAtom(
				row.Atom1ID, row.Atom1ProfileID, row.Atom1Text, row.Atom1Layout,
				row.Atom1CreatedAt, row.Atom1EditedAt,
				row.Atom1ResourceID, row.Atom1ResourceUrl, row.Atom1ResourceSource,
				row.Atom1ResourceMetadata, row.Atom1ResourceFetchedAt,
			),
			moleculeSlotAtom(
				row.Atom2ID, row.Atom2ProfileID, row.Atom2Text, row.Atom2Layout,
				row.Atom2CreatedAt, row.Atom2EditedAt,
				row.Atom2ResourceID, row.Atom2ResourceUrl, row.Atom2ResourceSource,
				row.Atom2ResourceMetadata, row.Atom2ResourceFetchedAt,
			),
			moleculeSlotAtom(
				row.Atom3ID, row.Atom3ProfileID, row.Atom3Text, row.Atom3Layout,
				row.Atom3CreatedAt, row.Atom3EditedAt,
				row.Atom3ResourceID, row.Atom3ResourceUrl, row.Atom3ResourceSource,
				row.Atom3ResourceMetadata, row.Atom3ResourceFetchedAt,
			),
			moleculeSlotAtom(
				row.Atom4ID, row.Atom4ProfileID, row.Atom4Text, row.Atom4Layout,
				row.Atom4CreatedAt, row.Atom4EditedAt,
				row.Atom4ResourceID, row.Atom4ResourceUrl, row.Atom4ResourceSource,
				row.Atom4ResourceMetadata, row.Atom4ResourceFetchedAt,
			),
		},
	}
}

// getMoleculeRowToProto mirrors moleculeRowToProto for the single-row GetMolecule
// query. GetMoleculeRow has the same column layout as ListMoleculesByProfileRow,
// so both share moleculeSlotAtom for per-atom mapping.
func getMoleculeRowToProto(row *db.GetMoleculeRow) *moleculev1.Molecule {
	return &moleculev1.Molecule{
		Id:        row.ID.String(),
		ProfileId: row.ProfileID.String(),
		Title:     row.Title,
		CreatedAt: row.CreatedAt.Time.UTC().Format("2006-01-02T15:04:05Z"),
		Atoms: []*atomv1.Atom{
			moleculeSlotAtom(
				row.Atom1ID, row.Atom1ProfileID, row.Atom1Text, row.Atom1Layout,
				row.Atom1CreatedAt, row.Atom1EditedAt,
				row.Atom1ResourceID, row.Atom1ResourceUrl, row.Atom1ResourceSource,
				row.Atom1ResourceMetadata, row.Atom1ResourceFetchedAt,
			),
			moleculeSlotAtom(
				row.Atom2ID, row.Atom2ProfileID, row.Atom2Text, row.Atom2Layout,
				row.Atom2CreatedAt, row.Atom2EditedAt,
				row.Atom2ResourceID, row.Atom2ResourceUrl, row.Atom2ResourceSource,
				row.Atom2ResourceMetadata, row.Atom2ResourceFetchedAt,
			),
			moleculeSlotAtom(
				row.Atom3ID, row.Atom3ProfileID, row.Atom3Text, row.Atom3Layout,
				row.Atom3CreatedAt, row.Atom3EditedAt,
				row.Atom3ResourceID, row.Atom3ResourceUrl, row.Atom3ResourceSource,
				row.Atom3ResourceMetadata, row.Atom3ResourceFetchedAt,
			),
			moleculeSlotAtom(
				row.Atom4ID, row.Atom4ProfileID, row.Atom4Text, row.Atom4Layout,
				row.Atom4CreatedAt, row.Atom4EditedAt,
				row.Atom4ResourceID, row.Atom4ResourceUrl, row.Atom4ResourceSource,
				row.Atom4ResourceMetadata, row.Atom4ResourceFetchedAt,
			),
		},
	}
}

func moleculeSlotAtom(
	id, profileID pgtype.UUID,
	text pgtype.Text,
	layout string,
	createdAt, editedAt pgtype.Timestamptz,
	resourceID pgtype.UUID,
	resourceURL, resourceSource pgtype.Text,
	resourceMetadata []byte,
	resourceFetchedAt pgtype.Timestamptz,
) *atomv1.Atom {
	a := &atomv1.Atom{
		Id:        id.String(),
		ProfileId: profileID.String(),
		Text:      text.String,
		Layout:    layout,
		CreatedAt: createdAt.Time.UTC().Format("2006-01-02T15:04:05Z"),
	}
	if editedAt.Valid {
		a.EditedAt = editedAt.Time.UTC().Format("2006-01-02T15:04:05Z")
	}
	if resourceID.Valid {
		a.Resource = resourceToProto(
			resourceID.String(),
			resourceURL.String,
			resourceSource.String,
			resourceFetchedAt.Valid,
			resourceMetadata,
		)
	}
	return a
}
