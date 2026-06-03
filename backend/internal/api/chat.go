package api

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"connectrpc.com/connect"
	"github.com/jackc/pgx/v5/pgtype"
	"slices"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
	"github.com/sukhmai/take/internal/apiutil"
	"github.com/sukhmai/take/internal/auth"
	"github.com/sukhmai/take/internal/db"
	chatv1 "github.com/sukhmai/take/internal/gen/chat/v1"
	"github.com/sukhmai/take/internal/gen/chat/v1/chatv1connect"
)

type ChatHandler struct {
	pool *pgxpool.Pool
	db   *db.Queries
	rdb  *redis.Client
}

var _ chatv1connect.ChatServiceHandler = (*ChatHandler)(nil)

func (h *ChatHandler) GetOrCreateConversation(ctx context.Context, req *connect.Request[chatv1.GetOrCreateConversationRequest]) (*connect.Response[chatv1.GetOrCreateConversationResponse], error) {
	userID, err := auth.RequiredUserID(ctx)
	if err != nil {
		return nil, err
	}

	if len(req.Msg.ProfileIds) < 2 {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("at least two profile_ids required"))
	}

	profileUUIDs := make([]pgtype.UUID, len(req.Msg.ProfileIds))
	for i, pid := range req.Msg.ProfileIds {
		profileUUIDs[i], err = apiutil.ParseUUID(pid)
		if err != nil {
			return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid profile_id"))
		}
	}

	// Verify the authenticated user owns at least one of the profiles.
	ownedProfiles, err := h.db.ListProfilesByUserID(ctx, userID)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	owned := slices.ContainsFunc(ownedProfiles, func(p *db.Profile) bool {
		return slices.Contains(profileUUIDs, p.ID)
	})
	if !owned {
		return nil, connect.NewError(connect.CodePermissionDenied, errors.New("must include a profile you own"))
	}

	existing, err := h.db.FindConversationByParticipants(ctx, profileUUIDs)
	if err == nil && existing.Valid {
		participants, err := h.db.GetConversationParticipants(ctx, existing)
		if err != nil {
			return nil, connect.NewError(connect.CodeInternal, err)
		}
		return connect.NewResponse(&chatv1.GetOrCreateConversationResponse{
			Conversation: conversationToProto(existing, pgtype.Text{}, pgtype.Timestamptz{}, participants),
		}), nil
	}

	tx, err := h.pool.Begin(ctx)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	defer tx.Rollback(ctx) //nolint:errcheck

	qtx := h.db.WithTx(tx)

	conv, err := qtx.CreateConversation(ctx, pgtype.Text{})
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	if err := qtx.AddParticipants(ctx, db.AddParticipantsParams{
		ConversationID: conv.ID,
		ProfileIds:     profileUUIDs,
	}); err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&chatv1.GetOrCreateConversationResponse{
		Conversation: conversationToProto(conv.ID, conv.Name, conv.CreatedAt, profileUUIDs),
	}), nil
}

func (h *ChatHandler) SendMessage(ctx context.Context, req *connect.Request[chatv1.SendMessageRequest]) (*connect.Response[chatv1.SendMessageResponse], error) {
	userID, err := auth.RequiredUserID(ctx)
	if err != nil {
		return nil, err
	}

	if req.Msg.Body == "" {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("body is required"))
	}

	profileID, err := apiutil.ParseUUID(req.Msg.ProfileId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid profile_id"))
	}

	conversationID, err := apiutil.ParseUUID(req.Msg.ConversationId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid conversation_id"))
	}

	profile, err := h.db.GetProfileByID(ctx, profileID)
	if err != nil {
		return nil, connect.NewError(connect.CodeNotFound, errors.New("profile not found"))
	}
	if profile.UserID != userID {
		return nil, connect.NewError(connect.CodePermissionDenied, errors.New("profile does not belong to authenticated user"))
	}

	ok, err := h.db.IsParticipant(ctx, db.IsParticipantParams{ConversationID: conversationID, ProfileID: profileID})
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	if !ok {
		return nil, connect.NewError(connect.CodePermissionDenied, errors.New("not a participant in this conversation"))
	}

	msg, err := h.db.CreateMessage(ctx, db.CreateMessageParams{
		ConversationID: conversationID,
		SenderID:       profileID,
		Body:           req.Msg.Body,
	})
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	proto := messageToProto(msg)
	payload, _ := json.Marshal(proto)
	_ = h.rdb.Publish(ctx, "chat:"+conversationID.String(), payload).Err()

	return connect.NewResponse(&chatv1.SendMessageResponse{Message: proto}), nil
}

func (h *ChatHandler) ListMessages(ctx context.Context, req *connect.Request[chatv1.ListMessagesRequest]) (*connect.Response[chatv1.ListMessagesResponse], error) {
	_, err := auth.RequiredUserID(ctx)
	if err != nil {
		return nil, err
	}

	profileID, err := apiutil.ParseUUID(req.Msg.ProfileId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid profile_id"))
	}

	conversationID, err := apiutil.ParseUUID(req.Msg.ConversationId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid conversation_id"))
	}

	ok, err := h.db.IsParticipant(ctx, db.IsParticipantParams{ConversationID: conversationID, ProfileID: profileID})
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	if !ok {
		return nil, connect.NewError(connect.CodePermissionDenied, errors.New("not a participant in this conversation"))
	}

	pageSize := req.Msg.PageSize
	if pageSize <= 0 {
		pageSize = 50
	}

	params := db.ListMessagesParams{
		ConversationID: conversationID,
		PageSize:       pageSize + 1,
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

	rows, err := h.db.ListMessages(ctx, params)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	hasNextPage := len(rows) > int(pageSize)
	if hasNextPage {
		rows = rows[:pageSize]
	}

	msgs := make([]*chatv1.Message, len(rows))
	for i, row := range rows {
		msgs[i] = messageToProto(row)
	}

	return connect.NewResponse(&chatv1.ListMessagesResponse{
		Messages:    msgs,
		HasNextPage: hasNextPage,
	}), nil
}

func (h *ChatHandler) WatchConversation(ctx context.Context, req *connect.Request[chatv1.WatchConversationRequest], stream *connect.ServerStream[chatv1.WatchConversationResponse]) error {
	_, err := auth.RequiredUserID(ctx)
	if err != nil {
		return err
	}

	profileID, err := apiutil.ParseUUID(req.Msg.ProfileId)
	if err != nil {
		return connect.NewError(connect.CodeInvalidArgument, errors.New("invalid profile_id"))
	}

	conversationID, err := apiutil.ParseUUID(req.Msg.ConversationId)
	if err != nil {
		return connect.NewError(connect.CodeInvalidArgument, errors.New("invalid conversation_id"))
	}

	ok, err := h.db.IsParticipant(ctx, db.IsParticipantParams{ConversationID: conversationID, ProfileID: profileID})
	if err != nil {
		return connect.NewError(connect.CodeInternal, err)
	}
	if !ok {
		return connect.NewError(connect.CodePermissionDenied, errors.New("not a participant in this conversation"))
	}

	pubsub := h.rdb.Subscribe(ctx, "chat:"+conversationID.String())
	defer pubsub.Close()

	ch := pubsub.Channel()
	for {
		select {
		case msg, ok := <-ch:
			if !ok {
				return nil
			}
			var proto chatv1.Message
			if err := json.Unmarshal([]byte(msg.Payload), &proto); err != nil {
				continue
			}
			if err := stream.Send(&chatv1.WatchConversationResponse{Message: &proto}); err != nil {
				return err
			}
		case <-ctx.Done():
			return nil
		}
	}
}

func (h *ChatHandler) ListConversations(ctx context.Context, req *connect.Request[chatv1.ListConversationsRequest]) (*connect.Response[chatv1.ListConversationsResponse], error) {
	_, err := auth.RequiredUserID(ctx)
	if err != nil {
		return nil, err
	}

	profileID, err := apiutil.ParseUUID(req.Msg.ProfileId)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("invalid profile_id"))
	}

	rows, err := h.db.ListConversationsByProfile(ctx, profileID)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	convIDs := make([]pgtype.UUID, len(rows))
	for i, row := range rows {
		convIDs[i] = row.ID
	}

	allParticipants, err := h.db.GetParticipantsForConversations(ctx, convIDs)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	participantMap := make(map[string][]pgtype.UUID, len(rows))
	for _, p := range allParticipants {
		key := p.ConversationID.String()
		participantMap[key] = append(participantMap[key], p.ProfileID)
	}

	convs := make([]*chatv1.Conversation, len(rows))
	for i, row := range rows {
		convs[i] = conversationToProto(row.ID, row.Name, row.CreatedAt, participantMap[row.ID.String()])
	}

	return connect.NewResponse(&chatv1.ListConversationsResponse{Conversations: convs}), nil
}

func messageToProto(m *db.Message) *chatv1.Message {
	return &chatv1.Message{
		Id:             m.ID.String(),
		ConversationId: m.ConversationID.String(),
		SenderId:       m.SenderID.String(),
		Body:           m.Body,
		CreatedAt:      m.CreatedAt.Time.UTC().Format(time.RFC3339),
	}
}

func conversationToProto(id pgtype.UUID, name pgtype.Text, createdAt pgtype.Timestamptz, participants []pgtype.UUID) *chatv1.Conversation {
	pids := make([]string, len(participants))
	for i, p := range participants {
		pids[i] = p.String()
	}
	c := &chatv1.Conversation{
		Id:         id.String(),
		ProfileIds: pids,
		Name:       name.String,
	}
	if createdAt.Valid {
		c.CreatedAt = createdAt.Time.UTC().Format(time.RFC3339)
	}
	return c
}
