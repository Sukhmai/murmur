package api

import (
	"log"
	"net/http"

	"connectrpc.com/connect"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-webauthn/webauthn/webauthn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
	"github.com/sukhmai/take/internal/auth"
	"github.com/sukhmai/take/internal/db"
	atomv1connect "github.com/sukhmai/take/internal/gen/atom/v1/atomv1connect"
	"github.com/sukhmai/take/internal/gen/chat/v1/chatv1connect"
	"github.com/sukhmai/take/internal/gen/hello/v1/hellov1connect"
	"github.com/sukhmai/take/internal/gen/map/v1/mapv1connect"
	moleculev1connect "github.com/sukhmai/take/internal/gen/molecule/v1/moleculev1connect"
	"github.com/sukhmai/take/internal/gen/profile/v1/profilev1connect"
	"github.com/sukhmai/take/internal/gen/user/v1/userv1connect"
	"github.com/sukhmai/take/internal/store"
)

type Server struct {
	db      *db.Queries
	handler http.Handler
}

func NewServer(pool *pgxpool.Pool, rdb *redis.Client, rpID, rpOrigin string, jwtSecret []byte) *Server {
	queries := db.New(pool)

	wn, err := webauthn.New(&webauthn.Config{
		RPDisplayName: "Take",
		RPID:          rpID,
		RPOrigins:     []string{rpOrigin},
	})
	if err != nil {
		log.Fatalf("webauthn: %v", err)
	}

	challenges := store.NewChallengeStore(rdb)
	authOptionalInterceptor := auth.NewOptionalInterceptor(jwtSecret)
	loggingInterceptor := newLoggingInterceptor()

	mux := http.NewServeMux()
	mux.Handle(hellov1connect.NewHelloServiceHandler(&HelloHandler{},
		connect.WithInterceptors(loggingInterceptor, authOptionalInterceptor),
	))
	mux.Handle(userv1connect.NewUserServiceHandler(&UserHandler{
		pool:       pool,
		db:         queries,
		webauthn:   wn,
		challenges: challenges,
	}, connect.WithInterceptors(loggingInterceptor)))
	mux.Handle(profilev1connect.NewProfileServiceHandler(&ProfileHandler{
		db: queries,
	}, connect.WithInterceptors(loggingInterceptor, authOptionalInterceptor)))
	mux.Handle(atomv1connect.NewAtomServiceHandler(&AtomHandler{
		db:  queries,
		rdb: rdb,
	}, connect.WithInterceptors(loggingInterceptor, authOptionalInterceptor)))
	mux.Handle(moleculev1connect.NewMoleculeServiceHandler(&MoleculeHandler{
		db: queries,
	}, connect.WithInterceptors(loggingInterceptor, authOptionalInterceptor)))
	mux.Handle(mapv1connect.NewMapServiceHandler(&MapHandler{
		db: queries,
	}, connect.WithInterceptors(loggingInterceptor, authOptionalInterceptor)))
	mux.Handle(chatv1connect.NewChatServiceHandler(&ChatHandler{
		pool: pool,
		db:   queries,
		rdb:  rdb,
	}, connect.WithInterceptors(loggingInterceptor, auth.NewRequiredInterceptor(jwtSecret))))

	handler := middleware.Logger(middleware.Recoverer(mux))

	return &Server{db: queries, handler: handler}
}

func (s *Server) Start(addr string) error {
	return http.ListenAndServe(addr, s.handler)
}
