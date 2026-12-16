package kr.happiness.discovery.search;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** 검색 SQL. 필터는 값이 있을 때만 붙인다(타입 없는 null 바인딩을 피함). */
@Repository
public class SearchRepository {
    public record Hit(long photoId, long photographerId, double score) {}

    private final JdbcClient jdbc;

    public SearchRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * 키워드: tsvector(simple) OR 질의 + 낱말 trigram 유사도. 한국어 조사("바다에서")를 위해 3글자 이상 한글 낱말은 끝 1글자를 뗀 형태도 넣는다.
     */
    public List<Hit> keyword(String q, String region, String genre, int limit) {
        String tsq = toTsQuery(q);
        if (tsq.isEmpty()) return List.of();
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("tsq", tsq);
        params.put("q", q);
        params.put("limit", limit);
        String sql = """
                SELECT p.id, p.photographer_id,
                       ts_rank_cd(p.search_tsv, to_tsquery('simple', :tsq), 1) * 2 + word_similarity(:q, p.search_text) AS score
                FROM photos p JOIN photographers g ON g.id = p.photographer_id
                WHERE (p.search_tsv @@ to_tsquery('simple', :tsq) OR :q <% p.search_text)
                """ + filters(region, genre, params) + " ORDER BY score DESC, p.id LIMIT :limit";
        return jdbc.sql(sql).params(params).query((rs, i) -> new Hit(rs.getLong(1), rs.getLong(2), rs.getDouble(3))).list();
    }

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
        return jdbc.sql(sql).params(params).query((rs, i) -> new Hit(rs.getLong(1), rs.getLong(2), rs.getDouble(3))).list();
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

    static String toVectorLiteral(float[] v) {
        StringBuilder sb = new StringBuilder(v.length * 10).append('[');
        for (int i = 0; i < v.length; i++) {
            if (i > 0) sb.append(',');
            sb.append(v[i]);
        }
        return sb.append(']').toString();
    }
}
