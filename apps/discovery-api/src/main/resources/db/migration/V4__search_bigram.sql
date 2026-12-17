-- 검색 1단계 개선: 한국어 2글자 색인 + 작가 이름을 색인 글에 넣기
--
-- 한국어는 띄어쓰기·조사·붙여 쓴 말("가족사진", "바닷가에서")이 많아 낱말 단위 tsvector로는 가운데 글자가 안 잡힌다.
-- 공식 확장 pg_bigm(2글자 GIN)과 같은 생각을 기본 tsvector로 한다: 한글 덩어리마다 2글자씩 잘라 따로 색인한다.
-- (pg_bigm은 이 개발 환경에서 패키지를 받을 수 없어 쓰지 않았다. 나중에 그 확장으로 바꿔도 질의 쪽만 고치면 된다.)
CREATE FUNCTION ko_bigrams(t TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
    SELECT coalesce(string_agg(
               CASE WHEN char_length(m[1]) = 1 THEN m[1] ELSE substr(m[1], i, 2) END, ' '), '')
    FROM regexp_matches(t, '[가-힣]+', 'g') AS m,
         LATERAL generate_series(1, greatest(char_length(m[1]) - 1, 1)) AS i
$$;

ALTER TABLE photos
    ADD COLUMN search_bigram TSVECTOR GENERATED ALWAYS AS (to_tsvector('simple', ko_bigrams(search_text))) STORED;
CREATE INDEX idx_photos_bigram ON photos USING GIN (search_bigram);

-- 작가 이름이 색인 글에 없어 이름으로 찾을 수 없었다 → 앞에 붙이고 임베딩을 다시 만든다.
UPDATE photos p
SET search_text = g.display_name || ' ' || p.search_text,
    embedding_status = 'PENDING'
FROM photographers g
WHERE g.id = p.photographer_id;
