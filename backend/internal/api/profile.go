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
	profilev1 "github.com/sukhmai/take/internal/gen/profile/v1"
	"github.com/sukhmai/take/internal/gen/profile/v1/profilev1connect"
)

type ProfileHandler struct {
	db *db.Queries
}

var _ profilev1connect.ProfileServiceHandler = (*ProfileHandler)(nil)

func (h *ProfileHandler) CreateProfile(ctx context.Context, req *connect.Request[profilev1.CreateProfileRequest]) (*connect.Response[profilev1.CreateProfileResponse], error) {
	userID, err := auth.RequiredUserID(ctx)
	if err != nil {
		return nil, err
	}

	if req.Msg.Username == "" {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("username is required"))
	}

	profile, err := h.db.CreateProfile(ctx, db.CreateProfileParams{
		UserID:    userID,
		Username:  req.Msg.Username,
		Bio:       pgtype.Text{String: req.Msg.Bio, Valid: req.Msg.Bio != ""},
		AvatarUrl: pgtype.Text{String: req.Msg.AvatarUrl, Valid: req.Msg.AvatarUrl != ""},
	})
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&profilev1.CreateProfileResponse{
		Profile: profileToProto(profile),
	}), nil
}

func (h *ProfileHandler) GetProfile(ctx context.Context, req *connect.Request[profilev1.GetProfileRequest]) (*connect.Response[profilev1.GetProfileResponse], error) {
	if req.Msg.ProfileId == "" {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("profile_id is required"))
	}

	id, err := apiutil.ParseUUID(req.Msg.ProfileId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid profile_id"))
	}

	profile, err := h.db.GetProfileByID(ctx, id)
	if err != nil {
		return nil, connect.NewError(connect.CodeNotFound, errors.New("profile not found"))
	}

	return connect.NewResponse(&profilev1.GetProfileResponse{
		Profile: profileToProto(profile),
	}), nil
}

func (h *ProfileHandler) GetProfileByUsername(ctx context.Context, req *connect.Request[profilev1.GetProfileByUsernameRequest]) (*connect.Response[profilev1.GetProfileByUsernameResponse], error) {
	if req.Msg.Username == "" {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("username is required"))
	}

	profile, err := h.db.GetProfileByUsername(ctx, req.Msg.Username)
	if err != nil {
		return nil, connect.NewError(connect.CodeNotFound, errors.New("profile not found"))
	}

	return connect.NewResponse(&profilev1.GetProfileByUsernameResponse{
		Profile: profileToProto(profile),
	}), nil
}

func (h *ProfileHandler) UpdateProfile(ctx context.Context, req *connect.Request[profilev1.UpdateProfileRequest]) (*connect.Response[profilev1.UpdateProfileResponse], error) {
	userID, err := auth.RequiredUserID(ctx)
	if err != nil {
		return nil, err
	}

	profileID, err := apiutil.ParseUUID(req.Msg.ProfileId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid profile_id"))
	}

	params := db.UpdateProfileParams{
		ID:     profileID,
		UserID: userID,
	}
	if req.Msg.Bio != nil {
		params.Bio = pgtype.Text{String: *req.Msg.Bio, Valid: true}
	}
	if req.Msg.AvatarUrl != nil {
		params.AvatarUrl = pgtype.Text{String: *req.Msg.AvatarUrl, Valid: true}
	}

	profile, err := h.db.UpdateProfile(ctx, params)
	if err != nil {
		return nil, connect.NewError(connect.CodeNotFound, errors.New("profile not found or not owned by user"))
	}

	return connect.NewResponse(&profilev1.UpdateProfileResponse{
		Profile: profileToProto(profile),
	}), nil
}

func (h *ProfileHandler) DeleteProfile(ctx context.Context, req *connect.Request[profilev1.DeleteProfileRequest]) (*connect.Response[profilev1.DeleteProfileResponse], error) {
	userID, err := auth.RequiredUserID(ctx)
	if err != nil {
		return nil, err
	}

	profileID, err := apiutil.ParseUUID(req.Msg.ProfileId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid profile_id"))
	}

	if err := h.db.DeleteProfile(ctx, db.DeleteProfileParams{
		ID:     profileID,
		UserID: userID,
	}); err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&profilev1.DeleteProfileResponse{}), nil
}

func (h *ProfileHandler) ListAllProfiles(ctx context.Context, req *connect.Request[profilev1.ListAllProfilesRequest]) (*connect.Response[profilev1.ListAllProfilesResponse], error) {
	pageSize := req.Msg.PageSize
	if pageSize <= 0 {
		pageSize = 20
	}

	params := db.ListAllProfilesParams{
		Limit: pageSize + 1,
	}

	if req.Msg.CursorTime != "" && req.Msg.CursorId != "" {
		t, err := time.Parse(time.RFC3339, req.Msg.CursorTime)
		if err != nil {
			return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid cursor_time"))
		}
		params.Column1 = pgtype.Timestamptz{Time: t, Valid: true}

		cursorID, err := apiutil.ParseUUID(req.Msg.CursorId)
		if err != nil {
			return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid cursor_id"))
		}
		params.Column2 = cursorID
	}

	rows, err := h.db.ListAllProfiles(ctx, params)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	hasNextPage := len(rows) > int(pageSize)
	if hasNextPage {
		rows = rows[:pageSize]
	}

	out := make([]*profilev1.Profile, len(rows))
	for i, p := range rows {
		out[i] = profileToProto(p)
	}

	return connect.NewResponse(&profilev1.ListAllProfilesResponse{
		Profiles:    out,
		HasNextPage: hasNextPage,
	}), nil
}

func (h *ProfileHandler) ListProfiles(ctx context.Context, req *connect.Request[profilev1.ListProfilesRequest]) (*connect.Response[profilev1.ListProfilesResponse], error) {
	userID, err := auth.RequiredUserID(ctx)
	if err != nil {
		return nil, err
	}

	profiles, err := h.db.ListProfilesByUserID(ctx, userID)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	out := make([]*profilev1.Profile, len(profiles))
	for i, p := range profiles {
		out[i] = profileToProto(p)
	}

	return connect.NewResponse(&profilev1.ListProfilesResponse{Profiles: out}), nil
}

// profileToProto converts a db.Profile into the proto Profile message.
func profileToProto(p *db.Profile) *profilev1.Profile {
	return &profilev1.Profile{
		Id:        p.ID.String(),
		Username:  p.Username,
		Bio:       p.Bio.String,
		AvatarUrl: p.AvatarUrl.String,
		CreatedAt: p.CreatedAt.Time.UTC().Format("2006-01-02T15:04:05Z"),
	}
}
