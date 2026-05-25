package api

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"connectrpc.com/connect"
	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/webauthn"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/sukhmai/take/internal/db"
	userv1 "github.com/sukhmai/take/internal/gen/user/v1"
	"github.com/sukhmai/take/internal/gen/user/v1/userv1connect"
	"github.com/sukhmai/take/internal/store"
)

type UserHandler struct {
	db         *db.Queries
	webauthn   *webauthn.WebAuthn
	challenges *store.ChallengeStore
}

var _ userv1connect.UserServiceHandler = (*UserHandler)(nil)

// webauthnUser satisfies webauthn.User for a pseudonymous (ID-only) user.
type webauthnUser struct {
	id          []byte
	credentials []webauthn.Credential
}

func (u *webauthnUser) WebAuthnID() []byte                         { return u.id }
func (u *webauthnUser) WebAuthnName() string                       { return uuid.Must(uuid.FromBytes(u.id)).String() }
func (u *webauthnUser) WebAuthnDisplayName() string                { return "Passkey User" }
func (u *webauthnUser) WebAuthnCredentials() []webauthn.Credential { return u.credentials }

type registrationSession struct {
	UserID      string             `json:"user_id"`
	SessionData *webauthn.SessionData `json:"session_data"`
}

func (h *UserHandler) CreateUser(ctx context.Context, req *connect.Request[userv1.CreateUserRequest]) (*connect.Response[userv1.CreateUserResponse], error) {
	user, err := h.db.CreateUser(ctx)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	return connect.NewResponse(&userv1.CreateUserResponse{
		Id: user.ID.String(),
	}), nil
}

func (h *UserHandler) BeginRegistration(ctx context.Context, req *connect.Request[userv1.BeginRegistrationRequest]) (*connect.Response[userv1.BeginRegistrationResponse], error) {
	dbUser, err := h.db.CreateUser(ctx)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	user := &webauthnUser{id: dbUser.ID.Bytes[:]}

	options, sessionData, err := h.webauthn.BeginRegistration(user)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	optionsJSON, err := json.Marshal(options.Response)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	session := registrationSession{UserID: dbUser.ID.String(), SessionData: sessionData}
	sessionJSON, err := json.Marshal(session)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	token := uuid.NewString()
	if err := h.challenges.Save(ctx, token, string(sessionJSON)); err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&userv1.BeginRegistrationResponse{
		OptionsJson:  string(optionsJSON),
		SessionToken: token,
	}), nil
}

func (h *UserHandler) FinishRegistration(ctx context.Context, req *connect.Request[userv1.FinishRegistrationRequest]) (*connect.Response[userv1.FinishRegistrationResponse], error) {
	sessionJSON, err := h.challenges.Take(ctx, req.Msg.SessionToken)
	if err != nil {
		return nil, connect.NewError(connect.CodeNotFound, errors.New("session not found or expired"))
	}

	var session registrationSession
	if err := json.Unmarshal([]byte(sessionJSON), &session); err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	userID, err := uuid.Parse(session.UserID)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	user := &webauthnUser{id: userID[:]}

	parsedAttestation, err := protocol.ParseCredentialCreationResponseBody(strings.NewReader(req.Msg.AttestationJson))
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}

	credential, err := h.webauthn.CreateCredential(user, *session.SessionData, parsedAttestation)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}

	credentialJSON, err := json.Marshal(credential)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	_, err = h.db.CreateCredential(ctx, db.CreateCredentialParams{
		UserID:         pgtype.UUID{Bytes: userID, Valid: true},
		Type:           db.CredentialTypeWebauthn,
		CredentialData: credentialJSON,
	})
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&userv1.FinishRegistrationResponse{
		UserId: session.UserID,
	}), nil
}

func (h *UserHandler) BeginLogin(ctx context.Context, req *connect.Request[userv1.BeginLoginRequest]) (*connect.Response[userv1.BeginLoginResponse], error) {
	options, sessionData, err := h.webauthn.BeginDiscoverableLogin()
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	optionsJSON, err := json.Marshal(options.Response)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	sessionJSON, err := json.Marshal(sessionData)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	token := uuid.NewString()
	if err := h.challenges.Save(ctx, token, string(sessionJSON)); err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&userv1.BeginLoginResponse{
		OptionsJson:  string(optionsJSON),
		SessionToken: token,
	}), nil
}

func (h *UserHandler) FinishLogin(ctx context.Context, req *connect.Request[userv1.FinishLoginRequest]) (*connect.Response[userv1.FinishLoginResponse], error) {
	sessionJSON, err := h.challenges.Take(ctx, req.Msg.SessionToken)
	if err != nil {
		return nil, connect.NewError(connect.CodeNotFound, errors.New("session not found or expired"))
	}

	var sessionData webauthn.SessionData
	if err := json.Unmarshal([]byte(sessionJSON), &sessionData); err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	parsedAssertion, err := protocol.ParseCredentialRequestResponseBody(strings.NewReader(req.Msg.AssertionJson))
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, err)
	}

	_, err = h.webauthn.ValidateDiscoverableLogin(func(rawID, userHandle []byte) (webauthn.User, error) {
		uid, err := uuid.FromBytes(userHandle)
		if err != nil {
			return nil, err
		}

		dbCreds, err := h.db.GetCredentialsByUserID(ctx, pgtype.UUID{Bytes: uid, Valid: true})
		if err != nil {
			return nil, err
		}

		creds := make([]webauthn.Credential, 0, len(dbCreds))
		for _, c := range dbCreds {
			var cred webauthn.Credential
			if err := json.Unmarshal(c.CredentialData, &cred); err != nil {
				return nil, err
			}
			creds = append(creds, cred)
		}

		return &webauthnUser{id: userHandle, credentials: creds}, nil
	}, sessionData, parsedAssertion)
	if err != nil {
		return nil, connect.NewError(connect.CodeUnauthenticated, err)
	}

	uid, err := uuid.FromBytes(parsedAssertion.Response.UserHandle)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&userv1.FinishLoginResponse{
		UserId: uid.String(),
	}), nil
}
