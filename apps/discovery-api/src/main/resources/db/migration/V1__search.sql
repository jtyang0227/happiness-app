-- 1단계: 작가·사진 하이브리드 검색
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE photographers (
    id                 BIGSERIAL PRIMARY KEY,
    external_member_id BIGINT UNIQUE,          -- 해피니스 회원 id(작가 본인 확인용)
    display_name       VARCHAR(60)  NOT NULL,
    region             VARCHAR(40)  NOT NULL,
    bio                TEXT,
    specialties        VARCHAR(200),
    base_price         INTEGER      NOT NULL DEFAULT 0,
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE photos (
    id               BIGSERIAL PRIMARY KEY,
    photographer_id  BIGINT       NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
    title            VARCHAR(120) NOT NULL,
    description      TEXT,
    genre            VARCHAR(30),
    mood             VARCHAR(30),
    tags             VARCHAR(300),
    search_text      TEXT         NOT NULL,   -- 제목·설명·장르·분위기·태그·작가 지역을 합친 색인용 글
    search_tsv       TSVECTOR GENERATED ALWAYS AS (to_tsvector('simple', search_text)) STORED,
    embedding        VECTOR(768),
    embedding_status VARCHAR(10)  NOT NULL DEFAULT 'PENDING', -- PENDING | READY | FAILED
    embedding_model  VARCHAR(60),
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_photos_photographer ON photos (photographer_id);
CREATE INDEX idx_photos_tsv ON photos USING GIN (search_tsv);
CREATE INDEX idx_photos_trgm ON photos USING GIN (search_text gin_trgm_ops);
CREATE INDEX idx_photos_embedding ON photos USING hnsw (embedding vector_cosine_ops);
CREATE INDEX idx_photos_embedding_pending ON photos (id) WHERE embedding_status <> 'READY';
