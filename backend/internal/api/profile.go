package api

import (
	"context"
	"errors"

	"connectrpc.com/connect"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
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
		Id:        profile.ID.String(),
		Username:  profile.Username,
		CreatedAt: profile.CreatedAt.Time.UTC().Format("2006-01-02T15:04:05Z"),
	}), nil
}

func (h *ProfileHandler) DeleteProfile(ctx context.Context, req *connect.Request[profilev1.DeleteProfileRequest]) (*connect.Response[profilev1.DeleteProfileResponse], error) {
	userID, err := auth.RequiredUserID(ctx)
	if err != nil {
		return nil, err
	}

	profileID, err := uuid.Parse(req.Msg.ProfileId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid profile_id"))
	}

	if err := h.db.DeleteProfile(ctx, db.DeleteProfileParams{
		ID:     pgtype.UUID{Bytes: profileID, Valid: true},
		UserID: userID,
	}); err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&profilev1.DeleteProfileResponse{}), nil
}
