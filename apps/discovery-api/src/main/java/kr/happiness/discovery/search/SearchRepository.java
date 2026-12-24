package kr.happiness.discovery.search;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.support.TransactionTemplate;

/** 검색 SQL. 필터는 값이 있을 때만 붙인다(타입 없는 null 바인딩을 피함). */
@Repository
public class SearchRepository {
    public record Hit(long photoId, long photographerId, double score) {}

    private static final Pattern HANGUL_RUN = Pattern.compile("[가-힣]+");

    private final JdbcClient jdbc;
    private final TransactionTemplate tx;
    /** 2글자 점수 가중치(0 = 2글자 색인 안 씀). 값은 평가 개발 절반으로 골랐다(docs/EVAL.md). */
    static final double DEFAULT_BIGRAM_WEIGHT = 1.0;
    /** 평가에서 개선 전후를 같은 색인으로 비교하려고 바꿀 수 있게 둔다(운영은 기본값). */
    private volatile double bigramWeight = DEFAULT_BIGRAM_WEIGHT;
    private volatile boolean vectorTuning = true;

    public SearchRepository(JdbcClient jdbc, TransactionTemplate tx) {
        this.jdbc = jdbc;
        this.tx = tx;
    }

    void setBigramWeight(double w) { this.bigramWeight = w; }

    void setVectorTuning(boolean on) { this.vectorTuning = on; }

    /**
     * 키워드: tsvector(simple) OR 질의 + 낱말 trigram 유사도 + 한글 2글자 색인.
     * 한국어 조사("바다에서")를 위해 3글자 이상 한글 낱말은 끝 1글자를 뗀 형태도 넣는다.
     * 2글자 색인은 낱말 가운데에 든 말("가족사진" 안의 "사진")을 잡는다: 질의 낱말의 2글자 조각이 모두 들어 있으면 맞은 것으로 보고,
     * 점수는 겹치는 조각이 많을수록 높인다.
     */
    public List<Hit> keyword(String q, String region, String genre, int limit) {
        String tsq = toTsQuery(q);
        if (tsq.isEmpty()) return List.of();
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("tsq", tsq);
        params.put("q", q);
        params.put("limit", limit);
        double bw = bigramWeight;
        Bigrams bg = bw > 0 ? bigramQueries(q) : Bigrams.EMPTY;
        String bigramScore = "";
        String bigramMatch = "";
        if (!bg.any().isEmpty()) {
            params.put("bgAny", bg.any());
            params.put("bgAll", bg.all());
            params.put("bw", bw);
            bigramScore = " + :bw * ts_rank_cd(p.search_bigram, to_tsquery('simple', :bgAny), 1)";
            bigramMatch = " OR p.search_bigram @@ to_tsquery('simple', :bgAll)";
        }
        String sql = """
                SELECT p.id, p.photographer_id,
                       ts_rank_cd(p.search_tsv, to_tsquery('simple', :tsq), 1) * 2 + word_similarity(:q, p.search_text)%s AS score
                FROM photos p JOIN photographers g ON g.id = p.photographer_id
                WHERE (p.search_tsv @@ to_tsquery('simple', :tsq) OR :q <%% p.search_text%s)
                """.formatted(bigramScore, bigramMatch) + filters(region, genre, params) + " ORDER BY score DESC, p.id LIMIT :limit";
        return jdbc.sql(sql).params(params).query((rs, i) -> new Hit(rs.getLong(1), rs.getLong(2), rs.getDouble(3))).list();
    }

    /**
     * 벡터: HNSW 근사 검색. pgvector 공식 문서 권장대로
     * ① 후보 수(hnsw.ef_search, 기본 40)를 가져올 개수보다 크게 — 기본값이면 LIMIT 50이어도 40개까지만 나온다.
     * ② 지역·장르 필터가 있으면 색인이 먼저 뽑은 후보 중 일부만 남으므로 반복 스캔(hnsw.iterative_scan)으로 모자란 만큼 더 찾는다.
     *    pgvector 1.0부터는 기본으로 켜져 있지만 0.8.x(관리형 DB에 많은 판)는 꺼져 있어 명시한다. 순서가 정확한 strict_order.
     * set_config(..., true)는 SET LOCAL과 같아 트랜잭션 안에서만 유지된다 → 트랜잭션으로 감싸 커넥션 풀에 설정이 남지 않게 한다.
     * vectorTuning=false는 비교용으로 pgvector 0.8 기본값(후보 40, 반복 스캔 끔)을 그대로 쓴다.
     */
    public List<Hit> vector(float[] queryVec, String model, String region, String genre, int limit) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("vec", toVectorLiteral(queryVec));
        params.put("model", model);
        params.put("limit", limit);
        String sql = """
                SELECT p.id, p.photographer_id, 1 - (p.embedding <=> CAST(:vec AS vector)) AS score
                FROM photos p JOIN photographers g ON g.id = p.photographer_id
                WHERE p.embedding_status = 'READY' AND p.embedding_model = :model
                """ + filters(region, genre, params) + " ORDER BY p.embedding <=> CAST(:vec AS vector), p.id LIMIT :limit";
        String efSearch = vectorTuning ? String.valueOf(Math.max(100, limit * 2)) : "40";
        String iterative = vectorTuning ? "strict_order" : "off";
        return tx.execute(status -> {
            jdbc.sql("SELECT set_config('hnsw.ef_search', :ef, true), set_config('hnsw.iterative_scan', :it, true)")
                    .param("ef", efSearch).param("it", iterative).query().singleRow();
            return jdbc.sql(sql).params(params).query((rs, i) -> new Hit(rs.getLong(1), rs.getLong(2), rs.getDouble(3))).list();
        });
    }

    public void saveEmbedding(long photoId, float[] vec, String model) {
        jdbc.sql("UPDATE photos SET embedding = CAST(:vec AS vector), embedding_status = 'READY', embedding_model = :model WHERE id = :id")
                .param("vec", toVectorLiteral(vec)).param("model", model).param("id", photoId).update();
    }

    public void markEmbeddingFailed(Iterable<Long> photoIds) {
        for (Long id : photoIds) {
            jdbc.sql("UPDATE photos SET embedding_status = 'FAILED' WHERE id = :id AND embedding_status <> 'READY'").param("id", id).update();
        }
    }

    /** 색인이 필요한 사진: 대기·실패, 또는 지금 모델과 다른 모델로 만든 것. */
    public List<Long> findPhotosNeedingEmbedding(String model, int limit) {
        return jdbc.sql("""
                SELECT id FROM photos
                WHERE embedding_status <> 'READY' OR embedding_model IS DISTINCT FROM :model
                ORDER BY id LIMIT :limit
                """).param("model", model).param("limit", limit).query(Long.class).list();
    }

    private static String filters(String region, String genre, Map<String, Object> params) {
        StringBuilder sb = new StringBuilder();
        if (region != null && !region.isBlank()) {
            sb.append(" AND g.region ILIKE :region ");
            params.put("region", "%" + escapeLike(region.strip()) + "%");
        }
        if (genre != null && !genre.isBlank()) {
            sb.append(" AND p.genre = :genre ");
            params.put("genre", genre.strip());
        }
        return sb.toString();
    }

    private static String escapeLike(String s) {
        return s.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    static String toTsQuery(String q) {
        LinkedHashSet<String> terms = new LinkedHashSet<>();
        for (String raw : q.split("\\s+")) {
            String t = raw.replaceAll("[^0-9A-Za-z가-힣]", "").toLowerCase();
            if (t.isEmpty()) continue;
            terms.add(t + ":*");
            if (t.length() >= 3 && t.chars().allMatch(c -> c >= 0xAC00 && c <= 0xD7A3)) {
                terms.add(t.substring(0, t.length() - 1) + ":*");
            }
            if (terms.size() >= 24) break;
        }
        return String.join(" | ", new ArrayList<>(terms));
    }

    record Bigrams(String all, String any) {
        static final Bigrams EMPTY = new Bigrams("", "");
    }

    /**
     * 질의 → 2글자 tsquery 두 가지. all: 낱말마다 (조각 AND)를 OR로 — pg_bigm의 LIKE '%낱말%'와 같은 뜻.
     * 3글자 이상 한글 낱말은 끝 1글자를 뗀 형태(조사)도 후보로 넣는다. any: 모든 조각 OR — 겹침 정도로 점수를 매긴다.
     */
    static Bigrams bigramQueries(String q) {
        LinkedHashSet<String> words = new LinkedHashSet<>();
        Matcher m = HANGUL_RUN.matcher(q);
        while (m.find() && words.size() < 12) {
            String w = m.group();
            words.add(w);
            if (w.length() >= 3) words.add(w.substring(0, w.length() - 1));
        }
        List<String> alls = new ArrayList<>();
        LinkedHashSet<String> any = new LinkedHashSet<>();
        for (String w : words) {
            List<String> grams = bigrams(w);
            any.addAll(grams);
            alls.add(grams.size() == 1 ? grams.getFirst() : "(" + String.join(" & ", grams) + ")");
        }
        if (alls.isEmpty()) return Bigrams.EMPTY;
        return new Bigrams(String.join(" | ", alls), String.join(" | ", any));
    }

    /** DB 함수 ko_bigrams와 같은 규칙: 1글자는 그대로, 그 밖은 2글자씩. */
    static List<String> bigrams(String hangulRun) {
        if (hangulRun.length() == 1) return List.of(hangulRun);
        List<String> out = new ArrayList<>();
        for (int i = 0; i + 2 <= hangulRun.length(); i++) out.add(hangulRun.substring(i, i + 2));
        return out.stream().distinct().toList();
    }

    static String toVectorLiteral(float[] v) {
        StringBuilder sb = new StringBuilder(v.length * 10).append('[');
        for (int i = 0; i < v.length; i++) {
            if (i > 0) sb.append(',');
            sb.append(v[i]);
        }
        return sb.append(']').toString();
    }
}
