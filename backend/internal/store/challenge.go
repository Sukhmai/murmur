package store

import (
	"context"
	"time"

	"github.com/redis/go-redis/v9"
)

const challengeTTL = 5 * time.Minute

type ChallengeStore struct {
	rdb *redis.Client
}

func NewChallengeStore(rdb *redis.Client) *ChallengeStore {
	return &ChallengeStore{rdb: rdb}
}

func (s *ChallengeStore) Save(ctx context.Context, token, data string) error {
	return s.rdb.Set(ctx, challengeKey(token), data, challengeTTL).Err()
}

// Take retrieves and atomically deletes the challenge, preventing replay.
func (s *ChallengeStore) Take(ctx context.Context, token string) (string, error) {
	return s.rdb.GetDel(ctx, challengeKey(token)).Result()
}

func challengeKey(token string) string {
	return "challenge:" + token
}
