package kr.happiness.discovery.search;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;

/** 합성 카탈로그를 넣고 3가지 검색 방식을 같은 질문으로 잰다. */
public final class SearchEval {
    public record Metrics(String mode, double recall10, double ndcg10, double mrr, long p50Ms, long p95Ms) {
        public String row() {
            return String.format("| %s | %.3f | %.3f | %.3f | %d | %d |", mode, recall10, ndcg10, mrr, p50Ms, p95Ms);
        }
    }

    private SearchEval() {}

    public static SyntheticCatalog seed(JdbcClient jdbc, PhotographerRepository photographers, CatalogService catalog,
                                        IndexingService indexing) {
        SyntheticCatalog data = seedOnly(jdbc, photographers, catalog);
        indexing.indexPending();
        return data;
    }

    /** 임베딩 색인 없이 카탈로그만 넣는다(문서 형식을 바꿔 가며 직접 색인하는 비교용). */
    public static SyntheticCatalog seedOnly(JdbcClient jdbc, PhotographerRepository photographers, CatalogService catalog) {
        return seedOnly(jdbc, photographers, catalog, new SyntheticCatalog(20261216L));
    }

    public static SyntheticCatalog seedOnly(JdbcClient jdbc, PhotographerRepository photographers, CatalogService catalog, SyntheticCatalog data) {
        jdbc.sql("TRUNCATE photographers RESTART IDENTITY CASCADE").update();
        for (var ps : data.photographers) {
            Photographer g = photographers.save(new Photographer(null, ps.name(), ps.region(), null, ps.specialties(), ps.basePrice()));
            for (var p : ps.photos()) {
                catalog.save(g, new Photo(g.getId(), p.title(), p.description(), null, null, p.tags()));
            }
        }
        return data;
    }

    public static Map<SearchMode, Metrics> run(SyntheticCatalog data, SearchService search) {
        return run(data.queries, search);
    }

    public static Map<SearchMode, Metrics> run(List<SyntheticCatalog.Query> queries, SearchService search) {
        return run(queries, search, q -> null);
    }

    /**
     * 지역 필터 질문: 바꿔 말하기 질문마다 정답 작가 한 명의 지역으로 거르고, 정답도 그 지역 작가로 줄인다.
     * 필터가 붙으면 벡터 색인(HNSW)이 후보를 먼저 뽑고 나서 거르기 때문에 결과가 모자랄 수 있다 — 그걸 재려는 세트.
     */
    public static List<SyntheticCatalog.Query> regionFiltered(SyntheticCatalog data, List<SyntheticCatalog.Query> queries) {
        Map<String, String> regionOf = new LinkedHashMap<>();
        data.photographers.forEach(p -> regionOf.put(p.name(), p.region()));
        List<SyntheticCatalog.Query> out = new ArrayList<>();
        for (var q : queries) {
            String region = q.grades().entrySet().stream().filter(e -> e.getValue() == 2).map(e -> regionOf.get(e.getKey()))
                    .findFirst().orElse(regionOf.get(q.grades().keySet().iterator().next()));
            Map<String, Integer> grades = new LinkedHashMap<>();
            q.grades().forEach((name, g) -> { if (region.equals(regionOf.get(name))) grades.put(name, g); });
            out.add(new SyntheticCatalog.Query(q.text(), q.genre(), q.mood(), region, grades));
        }
        return out;
    }

    /** 지역 필터 세트 전용: place 칸에 넣어 둔 지역으로 거른다. */
    public static Map<SearchMode, Metrics> runRegion(List<SyntheticCatalog.Query> filtered, SearchService search) {
        return run(filtered, search, SyntheticCatalog.Query::place);
    }

    private static Map<SearchMode, Metrics> run(List<SyntheticCatalog.Query> queries, SearchService search,
                                                java.util.function.Function<SyntheticCatalog.Query, String> regionOf) {
        Map<SearchMode, Metrics> out = new LinkedHashMap<>();
        for (SearchMode mode : SearchMode.values()) {
            search.search(queries.getFirst().text(), regionOf.apply(queries.getFirst()), null, mode, 10); // 데우기
            double recall = 0, ndcg = 0, mrr = 0;
            List<Long> took = new ArrayList<>();
            for (var q : queries) {
                long t = System.nanoTime();
                SearchResult r = search.search(q.text(), regionOf.apply(q), null, mode, 10);
                took.add((System.nanoTime() - t) / 1_000_000);
                List<String> names = r.photographers().stream().map(SearchResult.PhotographerHit::displayName).toList();
                recall += RankingMetrics.recallAtK(names, q.grades(), 10);
                ndcg += RankingMetrics.ndcgAtK(names, q.grades(), 10);
                mrr += RankingMetrics.reciprocalRank(names, q.grades());
            }
            int n = queries.size();
            out.put(mode, new Metrics(mode.name().toLowerCase(), recall / n, ndcg / n, mrr / n,
                    RankingMetrics.percentile(took, 0.5), RankingMetrics.percentile(took, 0.95)));
        }
        return out;
    }

    /**
     * 큰 표처럼 벡터 색인이 순서를 정하게 한다: 이 DB의 enable_seqscan·enable_sort를 끄고 풀 커넥션을 새로 받는다(시험 전용).
     * 사진 300장은 순차 탐색·정렬이 더 싸서 HNSW를 안 쓰므로(정확한 결과), 색인 설정(ef_search·반복 스캔)의 효과는 이렇게 재야 보인다.
     */
    public static <T> T withIndexScan(JdbcClient jdbc, javax.sql.DataSource ds, java.util.function.Supplier<T> body) {
        String db = jdbc.sql("SELECT current_database()").query(String.class).single();
        setSeqScan(jdbc, ds, db, "off");
        try {
            return body.get();
        } finally {
            setSeqScan(jdbc, ds, db, null);
        }
    }

    private static void setSeqScan(JdbcClient jdbc, javax.sql.DataSource ds, String db, String value) {
        String q = "\"" + db.replace("\"", "\"\"") + "\"";
        for (String setting : List.of("enable_seqscan", "enable_sort")) {
            jdbc.sql(value == null ? "ALTER DATABASE " + q + " RESET " + setting : "ALTER DATABASE " + q + " SET " + setting + " = " + value).update();
        }
        try {
            ds.unwrap(com.zaxxer.hikari.HikariDataSource.class).getHikariPoolMXBean().softEvictConnections();
        } catch (java.sql.SQLException e) {
            throw new IllegalStateException(e);
        }
    }

    public static String table(String title, Map<SearchMode, Metrics> m) {
        StringBuilder sb = new StringBuilder("### ").append(title).append('\n')
                .append("| 방식 | Recall@10 | nDCG@10 | MRR | p50 ms | p95 ms |\n|---|---|---|---|---|---|\n");
        m.values().forEach(x -> sb.append(x.row()).append('\n'));
        return sb.toString();
    }
}
