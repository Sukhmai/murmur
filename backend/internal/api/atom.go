package api

import (
	"context"
	"errors"
	"time"

	"connectrpc.com/connect"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/redis/go-redis/v9"
	"github.com/sukhmai/take/internal/apiutil"
	"github.com/sukhmai/take/internal/auth"
	"github.com/sukhmai/take/internal/db"
	atomv1 "github.com/sukhmai/take/internal/gen/atom/v1"
	"github.com/sukhmai/take/internal/gen/atom/v1/atomv1connect"
	resourcev1 "github.com/sukhmai/take/internal/gen/resource/v1"
	"github.com/sukhmai/take/internal/resource"
	"google.golang.org/protobuf/encoding/protojson"
)

type AtomHandler struct {
	db  *db.Queries
	rdb *redis.Client
}

const DEFAULT_PAGE_SIZE = 20

var _ atomv1connect.AtomServiceHandler = (*AtomHandler)(nil)

func (h *AtomHandler) CreateAtom(ctx context.Context, req *connect.Request[atomv1.CreateAtomRequest]) (*connect.Response[atomv1.CreateAtomResponse], error) {
	userID, err := auth.RequiredUserID(ctx)
	if err != nil {
		return nil, err
	}

	if req.Msg.ProfileId == "" {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("profile_id is required"))
	}

	hasText := req.Msg.Text != ""
	hasSource := req.Msg.Source != nil
	if !hasText && !hasSource {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("atom must have text or a source"))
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

	var resourceID pgtype.UUID
	switch s := req.Msg.Source.(type) {
	case *atomv1.CreateAtomRequest_ResourceUrl:
		r, err := h.db.UpsertResource(ctx, db.UpsertResourceParams{
			Url:    s.ResourceUrl,
			Source: string(resource.DetectSource(s.ResourceUrl)),
		})
		if err != nil {
			return nil, connect.NewError(connect.CodeInternal, err)
		}
		resourceID = r.ID
		// Non-blocking: enqueue metadata fetch for the worker.
		// Failure here is logged by the caller; the atom is still created.
		_ = resource.Enqueue(ctx, h.rdb, r.ID.String())
	}

	var quotedAtomID pgtype.UUID
	if s, ok := req.Msg.Source.(*atomv1.CreateAtomRequest_QuotedAtomId); ok {
		quotedAtomID, err = apiutil.ParseUUID(s.QuotedAtomId)
		if err != nil {
			return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid quoted_atom_id"))
		}
	}

	layout := req.Msg.Layout
	if layout == "" {
		layout = "compact"
	}

	atom, err := h.db.CreateAtom(ctx, db.CreateAtomParams{
		ProfileID:    profileID,
		Text:         pgtype.Text{String: req.Msg.Text, Valid: hasText},
		ResourceID:   resourceID,
		QuotedAtomID: quotedAtomID,
		Layout:       layout,
	})
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	row, err := h.db.GetAtom(ctx, atom.ID)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&atomv1.CreateAtomResponse{
		Atom: atomRowToProto(row),
	}), nil
}

func (h *AtomHandler) GetAtom(ctx context.Context, req *connect.Request[atomv1.GetAtomRequest]) (*connect.Response[atomv1.GetAtomResponse], error) {
	if req.Msg.AtomId == "" {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("atom_id is required"))
	}

	id, err := apiutil.ParseUUID(req.Msg.AtomId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid atom_id"))
	}

	row, err := h.db.GetAtom(ctx, id)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&atomv1.GetAtomResponse{
		Atom: atomRowToProto(row),
	}), nil
}

func (h *AtomHandler) ListAtomsByProfile(ctx context.Context, req *connect.Request[atomv1.ListAtomsByProfileRequest]) (*connect.Response[atomv1.ListAtomsByProfileResponse], error) {
	if req.Msg.ProfileId == "" {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("profile_id is required"))
	}

	profileID, err := apiutil.ParseUUID(req.Msg.ProfileId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid profile_id"))
	}

	pageSize := req.Msg.PageSize
	if pageSize <= 0 {
		pageSize = DEFAULT_PAGE_SIZE
	}

	params := db.ListAtomsByProfileParams{
		ProfileID: profileID,
		PageSize:  pageSize + 1, // fetch one extra to determine has_next_page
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

	rows, err := h.db.ListAtomsByProfile(ctx, params)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	hasNextPage := len(rows) > int(pageSize)
	if hasNextPage {
		rows = rows[:pageSize]
	}

	atoms := make([]*atomv1.Atom, len(rows))
	for i, row := range rows {
		atoms[i] = listAtomRowToProto(row)
	}

	return connect.NewResponse(&atomv1.ListAtomsByProfileResponse{
		Atoms:       atoms,
		HasNextPage: hasNextPage,
	}), nil
}

func (h *AtomHandler) DeleteAtom(ctx context.Context, req *connect.Request[atomv1.DeleteAtomRequest]) (*connect.Response[atomv1.DeleteAtomResponse], error) {
	userID, err := auth.RequiredUserID(ctx)
	if err != nil {
		return nil, err
	}

	atomID, err := apiutil.ParseUUID(req.Msg.AtomId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid atom_id"))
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

	if err := h.db.DeletePlacementsByRefId(ctx, atomID); err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	if err := h.db.DeleteAtom(ctx, db.DeleteAtomParams{
		ID:        atomID,
		ProfileID: profileID,
	}); err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&atomv1.DeleteAtomResponse{}), nil
}

func (h *AtomHandler) UpdateAtom(ctx context.Context, req *connect.Request[atomv1.UpdateAtomRequest]) (*connect.Response[atomv1.UpdateAtomResponse], error) {
	userID, err := auth.RequiredUserID(ctx)
	if err != nil {
		return nil, err
	}

	atomID, err := apiutil.ParseUUID(req.Msg.AtomId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid atom_id"))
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

	hasText := req.Msg.Text != ""
	if err := h.db.UpdateAtomText(ctx, db.UpdateAtomTextParams{
		ID:        atomID,
		Text:      pgtype.Text{String: req.Msg.Text, Valid: hasText},
		ProfileID: profileID,
	}); err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	row, err := h.db.GetAtom(ctx, atomID)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&atomv1.UpdateAtomResponse{
		Atom: atomRowToProto(row),
	}), nil
}

// resourceToProto builds a proto Resource from the denormalised columns that
// both GetAtomRow and ListAtomsByProfileRow expose.  When fetched is true it
// unmarshals the stored JSON into the correct metadata oneof case based on
// source; unrecognised sources leave metadata unset.
func resourceToProto(id, url, source string, fetched bool, metadata []byte) *atomv1.Resource {
	r := &atomv1.Resource{
		Id:      id,
		Url:     url,
		Source:  source,
		Fetched: fetched,
	}
	if !fetched || len(metadata) == 0 {
		return r
	}
	switch resource.Source(source) {
	case resource.SourceSpotify:
		var m resourcev1.MusicTrackMetadata
		if err := protojson.Unmarshal(metadata, &m); err == nil {
			r.Metadata = &atomv1.Resource_SpotifyTrack{SpotifyTrack: &m}
		}
	case resource.SourceLetterboxd:
		var m resourcev1.MovieMetadata
		if err := protojson.Unmarshal(metadata, &m); err == nil {
			r.Metadata = &atomv1.Resource_Movie{Movie: &m}
		}
	case resource.SourceGoodreads:
		var m resourcev1.BookMetadata
		if err := protojson.Unmarshal(metadata, &m); err == nil {
			r.Metadata = &atomv1.Resource_Book{Book: &m}
		}
	case resource.SourceX:
		var m resourcev1.TweetMetadata
		if err := protojson.Unmarshal(metadata, &m); err == nil {
			r.Metadata = &atomv1.Resource_Tweet{Tweet: &m}
		}
	case resource.SourceWikipedia:
		var m resourcev1.WikipediaMetadata
		if err := protojson.Unmarshal(metadata, &m); err == nil {
			r.Metadata = &atomv1.Resource_Wikipedia{Wikipedia: &m}
		}
	case resource.SourceSteam:
		var m resourcev1.SteamGameMetadata
		if err := protojson.Unmarshal(metadata, &m); err == nil {
			r.Metadata = &atomv1.Resource_SteamGame{SteamGame: &m}
		}
	case resource.SourceSubstack:
		var m resourcev1.SubstackPostMetadata
		if err := protojson.Unmarshal(metadata, &m); err == nil {
			r.Metadata = &atomv1.Resource_SubstackPost{SubstackPost: &m}
		}
	case resource.SourceYouTube:
		var m resourcev1.YouTubeVideoMetadata
		if err := protojson.Unmarshal(metadata, &m); err == nil {
			r.Metadata = &atomv1.Resource_YoutubeVideo{YoutubeVideo: &m}
		}
	// case resource.SourceAppleMusic:
	// 	var m resourcev1.MusicTrackMetadata
	// 	if err := protojson.Unmarshal(metadata, &m); err == nil {
	// 		r.Metadata = &atomv1.Resource_AppleMusicTrack{AppleMusicTrack: &m}
	// 	}
	case resource.SourceIMDB:
		var m resourcev1.MovieMetadata
		if err := protojson.Unmarshal(metadata, &m); err == nil {
			r.Metadata = &atomv1.Resource_ImdbMovie{ImdbMovie: &m}
		}
	// case resource.SourceReddit:
	// 	var m resourcev1.RedditPostMetadata
	// 	if err := protojson.Unmarshal(metadata, &m); err == nil {
	// 		r.Metadata = &atomv1.Resource_RedditPost{RedditPost: &m}
	// 	}
	case resource.SourceTikTok:
		var m resourcev1.TikTokVideoMetadata
		if err := protojson.Unmarshal(metadata, &m); err == nil {
			r.Metadata = &atomv1.Resource_TiktokVideo{TiktokVideo: &m}
		}
	case resource.SourceMyAnimeList:
		var m resourcev1.AnimeMetadata
		if err := protojson.Unmarshal(metadata, &m); err == nil {
			r.Metadata = &atomv1.Resource_MalAnime{MalAnime: &m}
		}
	case resource.SourceAniList:
		var m resourcev1.AnimeMetadata
		if err := protojson.Unmarshal(metadata, &m); err == nil {
			r.Metadata = &atomv1.Resource_AnilistAnime{AnilistAnime: &m}
		}
	case resource.SourceBluesky:
		var m resourcev1.BlueskyPostMetadata
		if err := protojson.Unmarshal(metadata, &m); err == nil {
			r.Metadata = &atomv1.Resource_BlueskyPost{BlueskyPost: &m}
		}
	case resource.SourceInstagram:
		var m resourcev1.InstagramPostMetadata
		if err := protojson.Unmarshal(metadata, &m); err == nil {
			r.Metadata = &atomv1.Resource_InstagramPost{InstagramPost: &m}
		}
	case resource.SourceGeneric:
		var m resourcev1.GenericMetadata
		if err := protojson.Unmarshal(metadata, &m); err == nil {
			r.Metadata = &atomv1.Resource_Generic{Generic: &m}
		}
	}
	return r
}

// listAtomRowToProto converts a ListAtomsByProfileRow into the proto Atom message.
func listAtomRowToProto(row *db.ListAtomsByProfileRow) *atomv1.Atom {
	a := &atomv1.Atom{
		Id:        row.ID.String(),
		ProfileId: row.ProfileID.String(),
		Text:      row.Text.String,
		Layout:    row.Layout,
		CreatedAt: row.CreatedAt.Time.UTC().Format("2006-01-02T15:04:05Z"),
	}
	if row.EditedAt.Valid {
		a.EditedAt = row.EditedAt.Time.UTC().Format("2006-01-02T15:04:05Z")
	}
	if row.QuotedAtomID.Valid {
		a.QuotedAtomId = row.QuotedAtomID.String()
	}
	if row.ResourceID.Valid {
		a.Resource = resourceToProto(
			row.ResourceID.String(),
			row.ResourceUrl.String,
			row.ResourceSource.String,
			row.ResourceFetchedAt.Valid,
			row.ResourceMetadata,
		)
	}
	return a
}

// atomRowToProto converts a GetAtomRow (atom + left-joined resource) into
// the proto Atom message.
func atomRowToProto(row *db.GetAtomRow) *atomv1.Atom {
	a := &atomv1.Atom{
		Id:        row.ID.String(),
		ProfileId: row.ProfileID.String(),
		Text:      row.Text.String,
		Layout:    row.Layout,
		CreatedAt: row.CreatedAt.Time.UTC().Format("2006-01-02T15:04:05Z"),
	}
	if row.EditedAt.Valid {
		a.EditedAt = row.EditedAt.Time.UTC().Format("2006-01-02T15:04:05Z")
	}
	if row.QuotedAtomID.Valid {
		a.QuotedAtomId = row.QuotedAtomID.String()
	}
	if row.ResourceID.Valid {
		a.Resource = resourceToProto(
			row.ResourceID.String(),
			row.ResourceUrl.String,
			row.ResourceSource.String,
			row.ResourceFetchedAt.Valid,
			row.ResourceMetadata,
		)
	}
	return a
}
