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
        jdbc.sql("TRUNCATE photographers RESTART IDENTITY CASCADE").update();
        SyntheticCatalog data = new SyntheticCatalog(20261216L);
        for (var ps : data.photographers) {
            Photographer g = photographers.save(new Photographer(null, ps.name(), ps.region(), null, ps.specialties(), ps.basePrice()));
            for (var p : ps.photos()) {
                catalog.save(g, new Photo(g.getId(), p.title(), p.description(), null, null, p.tags()));
            }
        }
        indexing.indexPending();
        return data;
    }

    public static Map<SearchMode, Metrics> run(SyntheticCatalog data, SearchService search) {
        return run(data.queries, search);
    }

    public static Map<SearchMode, Metrics> run(List<SyntheticCatalog.Query> queries, SearchService search) {
        Map<SearchMode, Metrics> out = new LinkedHashMap<>();
        for (SearchMode mode : SearchMode.values()) {
            search.search(queries.getFirst().text(), null, null, mode, 10); // 데우기
            double recall = 0, ndcg = 0, mrr = 0;
            List<Long> took = new ArrayList<>();
            for (var q : queries) {
                long t = System.nanoTime();
                SearchResult r = search.search(q.text(), null, null, mode, 10);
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

    public static String table(String title, Map<SearchMode, Metrics> m) {
        StringBuilder sb = new StringBuilder("### ").append(title).append('\n')
                .append("| 방식 | Recall@10 | nDCG@10 | MRR | p50 ms | p95 ms |\n|---|---|---|---|---|---|\n");
        m.values().forEach(x -> sb.append(x.row()).append('\n'));
        return sb.toString();
    }
}
