-- DROP TABLE IF EXISTS community_post_votes;
-- DROP TABLE IF EXISTS community_posts;
-- DROP TABLE IF EXISTS communities;
-- DROP TABLE IF EXISTS messages;
-- DROP TABLE IF EXISTS conversation_participants;
-- DROP TABLE IF EXISTS conversations;
-- DROP TABLE IF EXISTS atoms;
-- DROP TABLE IF EXISTS molecules;
-- DROP TABLE IF EXISTS credentials;
-- DROP TABLE IF EXISTS profiles;
-- DROP TABLE IF EXISTS resources;
-- DROP TABLE IF EXISTS users;
-- DROP TYPE IF EXISTS credential_type;

CREATE TABLE users (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TYPE credential_type AS ENUM ('webauthn', 'google', 'discord', 'reddit');

CREATE TABLE credentials (
    id              UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID            NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type            credential_type NOT NULL,
    credential_data JSONB           NOT NULL,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

CREATE INDEX ON credentials (user_id);

CREATE TABLE profiles (
    id              UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID            NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    username        VARCHAR(50)     NOT NULL UNIQUE,
    bio             TEXT,
    avatar_url      TEXT,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

CREATE INDEX ON profiles (user_id);

CREATE TABLE resources (
    id          UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    url         TEXT            NOT NULL UNIQUE,
    source      TEXT            NOT NULL DEFAULT 'generic',
    metadata    JSONB           NOT NULL DEFAULT '{}',
    fetched_at  TIMESTAMPTZ,
    created_at  TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

CREATE TABLE atoms (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id       UUID        REFERENCES profiles(id) ON DELETE SET NULL,
    text            TEXT,
    resource_id     UUID        REFERENCES resources(id),
    quoted_atom_id  UUID        REFERENCES atoms(id) ON DELETE SET NULL,
    layout          VARCHAR(20) NOT NULL DEFAULT 'compact',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    edited_at       TIMESTAMPTZ,
    CONSTRAINT atom_has_content CHECK (
        text IS NOT NULL OR resource_id IS NOT NULL OR quoted_atom_id IS NOT NULL
    ),
    CONSTRAINT atom_single_source CHECK (
        NOT (resource_id IS NOT NULL AND quoted_atom_id IS NOT NULL)
    )
);

CREATE INDEX ON atoms (profile_id);
CREATE INDEX ON atoms (resource_id);
CREATE INDEX ON atoms (quoted_atom_id);

CREATE TABLE communities (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(50) NOT NULL UNIQUE,
    description     TEXT,
    created_by      UUID        REFERENCES profiles(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE community_posts (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    atom_id         UUID        NOT NULL REFERENCES atoms(id) ON DELETE CASCADE,
    community_id    UUID        NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT community_post_unique UNIQUE (atom_id, community_id)
);

CREATE INDEX ON community_posts (community_id);
CREATE INDEX ON community_posts (atom_id);

CREATE TABLE community_post_votes (
    community_post_id   UUID        NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
    profile_id           UUID        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    vote                SMALLINT    NOT NULL CHECK (vote IN (1, -1)),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (community_post_id, profile_id)
);

CREATE TABLE conversations (
    id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    name       TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE conversation_participants (
    conversation_id UUID        NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    profile_id      UUID        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    joined_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (conversation_id, profile_id)
);

CREATE INDEX ON conversation_participants (profile_id);

CREATE TABLE messages (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID        NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id       UUID        NOT NULL REFERENCES profiles(id),
    body            TEXT        NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ON messages (conversation_id, created_at DESC);

CREATE TABLE molecules (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id  UUID        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    title       VARCHAR(100) NOT NULL,
    atom_1      UUID        NOT NULL REFERENCES atoms(id),
    atom_2      UUID        NOT NULL REFERENCES atoms(id),
    atom_3      UUID        NOT NULL REFERENCES atoms(id),
    atom_4      UUID        NOT NULL REFERENCES atoms(id),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ON molecules (profile_id, created_at DESC);

CREATE TABLE map_placements (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id  UUID        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    kind        VARCHAR(10) NOT NULL, -- 'atom' | 'molecule'
    ref_id      UUID        NOT NULL, -- the placed atom or molecule id
    grid_row    INT         NOT NULL, -- may be negative; map grows on all sides
    grid_col    INT         NOT NULL,
    grid_w      INT         NOT NULL, -- footprint width in cells
    grid_h      INT         NOT NULL, -- footprint height in cells
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT map_placement_unique UNIQUE (profile_id, kind, ref_id)
);

CREATE INDEX ON map_placements (profile_id);