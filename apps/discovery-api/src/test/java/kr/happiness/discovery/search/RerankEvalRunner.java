package kr.happiness.discovery.search;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import kr.happiness.discovery.IntegrationTest;
import kr.happiness.discovery.ai.AiUnavailableException;
import kr.happiness.discovery.ai.EmbeddingClient;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;

/**
 * 늘린 문항으로 ① 키워드 가중치를 다시 고르고 ② 그 순위의 위쪽 N장을 리랭커로 다시 줄 세우면 더 나아지는지 잰다.
 * 고르는 것은 개발 문항에서만 하고, 성적은 고르는 데 한 번도 안 쓴 확인 문항으로 낸다.
 * 실행: DISCOVERY_EVAL=rerank RERANKER_DIR=<model_int8.onnx·tokenizer.json 폴더> GEMINI_API_KEY=... ./gradlew test --tests '*RerankEvalRunner'
 * 임베딩과 리랭커 점수는 build/eval에 저장해 다시 돌릴 때 재사용한다. 결과: build/eval/rerank-eval.md
 */
@EnabledIfEnvironmentVariable(named = "DISCOVERY_EVAL", matches = "rerank|names")
@TestPropertySource(properties = {"discovery.ai.disabled=false", "discovery.ai.api-key=${GEMINI_API_KEY:}"})
class RerankEvalRunner extends IntegrationTest {
    private static final Path SCORES = Path.of("build/eval/rerank-scores.tsv");
    private static final int DEEP = 30;
    private static final double[] WEIGHTS = {0, 0.02, 0.05, 0.1, 0.2, 0.5, 1.0};
    private static final double CURRENT = 0.2; // 12/24까지 쓰던 값(비교 기준). 지금은 0

    @Autowired JdbcClient jdbc;
    @Autowired PhotographerRepository photographers;
    @Autowired PhotoRepository photos;
    @Autowired CatalogService catalog;
    @Autowired SearchRepository repo;
    @Autowired EmbeddingClient embeddings;

    record QuerySet(String name, List<SyntheticCatalog.Query> dev, List<SyntheticCatalog.Query> test) {}

    /** 질문 하나의 재료: 키워드·벡터 순위(사진 id). */
    record Ranked(List<Long> keyword, List<Long> vector) {
        List<Long> fused(double keywordWeight) {
            return new ArrayList<>(Rrf.fuse(List.of(keyword, vector), List.of(keywordWeight, 1.0), Rrf.DEFAULT_K).keySet());
        }
    }

    private final Map<Long, Photo> photoById = new HashMap<>();
    private final Map<Long, String> names = new HashMap<>();
    private final Map<String, Double> savedScores = new HashMap<>();
    private final Map<String, Ranked> ranked = new LinkedHashMap<>();
    private final List<Long> rerankMs = new ArrayList<>();

    @Test
    @EnabledIfEnvironmentVariable(named = "DISCOVERY_EVAL", matches = "rerank")
    void compareRerank() throws Exception {
        SyntheticCatalog data = SearchEval.seedOnly(jdbc, photographers, catalog);
        indexAll();

        // 개발: 처음 60개 + 12/23 1차 측정에 쓴 260개. 확인: 고르는 데 한 번도 안 쓴 190개.
        var seen = new ArrayList<>(data.queries);
        seen.addAll(data.moreQueries(160, 20261223L, false, data.queries));
        var unseen = data.moreQueries(100, 20261224L, true, data.queries);
        List<QuerySet> allSets = List.of(new QuerySet("바꿔 말하기", seen, data.moreQueries(100, 20261225L, false, seen)),
                new QuerySet("카탈로그에 없는 표현", unseen, data.moreQueries(50, 20261226L, true, unseen)),
                new QuerySet("작가 이름", data.exactQueries, data.moreExactQueries()));
        // 무료 하루 한도에 걸리면 아직 못 잰 확인 문항은 빼고 재고, 몇 개 뺐는지 적는다(다음에 다시 돌리면 채워진다).
        boolean quotaLeft = !"1".equals(System.getenv("EVAL_CACHED_ONLY")); // 1이면 저장해 둔 임베딩만 쓴다
        for (QuerySet s : allSets) for (var part : List.of(s.dev(), s.test())) for (var q : part) {
            if (!quotaLeft && !EvalSupport.hasQueryVector(embeddings, q.text())) continue;
            try {
                retrieve(q.text());
            } catch (AiUnavailableException e) {
                quotaLeft = false;
            }
        }
        List<QuerySet> sets = allSets.stream().map(s -> new QuerySet(s.name(), measured(s.dev()), measured(s.test()))).toList();

        Map<String, Function<SyntheticCatalog.Query, List<Long>>> weights = new LinkedHashMap<>();
        for (double w : WEIGHTS) weights.put("키워드 " + w, q -> ranked.get(q.text()).fused(w));
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < sets.size(); i++) out.append(String.format("%s: 개발 %d/%d · 확인 %d/%d%n", sets.get(i).name(), sets.get(i).dev().size(), allSets.get(i).dev().size(),
                sets.get(i).test().size(), allSets.get(i).test().size()));
        out.append("\n## 1. 키워드 가중치 — 개발 문항 nDCG@10\n");
        String bestWeight = choose(weights, sets, out);
        var current = weights.get("키워드 " + CURRENT);
        var base = weights.get(bestWeight);
        out.append("\n### 확인 문항: ").append(bestWeight).append(" vs 이전 값(").append(CURRENT).append(")\n");
        for (QuerySet s : sets) compare(s, "키워드 " + CURRENT, current, bestWeight, base, out);

        Files.writeString(Path.of("build/eval/rerank-eval.md"), out);

        if (Files.exists(SCORES)) for (String line : Files.readAllLines(SCORES)) {
            int cut = line.lastIndexOf('\t');
            savedScores.put(line.substring(0, cut), Double.parseDouble(line.substring(cut + 1)));
        }
        try (OnnxReranker reranker = new OnnxReranker(Path.of(System.getenv("RERANKER_DIR")))) {
            for (QuerySet s : sets) for (var part : List.of(s.dev(), s.test())) for (var q : part) score(q, base.apply(q), reranker);
        }
        Map<String, Function<SyntheticCatalog.Query, List<Long>>> ways = new LinkedHashMap<>();
        for (int n : new int[]{10, 20, 30}) {
            ways.put("리랭커만, 위 " + n + "장", q -> withRest(rerankTop(q, base.apply(q), n), base.apply(q)));
            ways.put("합침(RRF), 위 " + n + "장", q -> withRest(new ArrayList<>(Rrf.fuse(
                    List.of(base.apply(q).stream().limit(n).toList(), rerankTop(q, base.apply(q), n)), Rrf.DEFAULT_K).keySet()), base.apply(q)));
        }
        out.append("\n## 2. 리랭커 — ").append(bestWeight).append(" 위에 얹기, 개발 문항 nDCG@10\n");
        String bestWay = choose(ways, sets, out);
        out.append("\n### 확인 문항: 리랭커(").append(bestWay).append(") vs 없음\n");
        for (QuerySet s : sets) compare(s, "리랭커 없음", base, bestWay, ways.get(bestWay), out);
        if (!rerankMs.isEmpty()) out.append(String.format("%n리랭커 %d장 한 번: p50 %d ms, p95 %d ms (%d번, CPU %d코어)%n", DEEP,
                RankingMetrics.percentile(rerankMs, 0.5), RankingMetrics.percentile(rerankMs, 0.95), rerankMs.size(), Runtime.getRuntime().availableProcessors()));
        Files.writeString(Path.of("build/eval/rerank-eval.md"), out);
        System.out.println(out);
    }

    /**
     * 키워드 비중을 낮춰도 실제 같은 한글 이름을 찾는지 본다. 위 측정의 이름은 "작가 A01"이라 임베딩이 맞히기 쉬울 수 있다.
     * 실행: DISCOVERY_EVAL=names GEMINI_API_KEY=... 결과: build/eval/names-eval.md
     */
    @Test
    @EnabledIfEnvironmentVariable(named = "DISCOVERY_EVAL", matches = "names")
    void koreanNames() throws Exception {
        SyntheticCatalog data = SearchEval.seedOnly(jdbc, photographers, catalog, new SyntheticCatalog(20261216L, true));
        indexAll();
        List<SyntheticCatalog.Query> withGenre = new ArrayList<>(), nameOnly = new ArrayList<>();
        for (var p : data.photographers) {
            withGenre.add(new SyntheticCatalog.Query(p.name() + " " + p.specialties().split(", ")[0], null, null, null, Map.of(p.name(), 2)));
            nameOnly.add(new SyntheticCatalog.Query(p.name() + " 작가", null, null, null, Map.of(p.name(), 2)));
        }
        for (var q : withGenre) retrieve(q.text());
        for (var q : nameOnly) retrieve(q.text());
        StringBuilder out = new StringBuilder("한글 이름 60명, nDCG@10 (정답은 그 작가 한 명)\n| 방식 | 이름 + 장르 60 | 이름만 60 |\n|---|---|---|\n");
        for (double w : WEIGHTS) {
            Function<SyntheticCatalog.Query, List<Long>> way = q -> ranked.get(q.text()).fused(w);
            out.append(String.format("| 키워드 %s | %.3f | %.3f |%n", w, mean(ndcg(withGenre, way)), mean(ndcg(nameOnly, way))));
        }
        out.append(String.format("| 키워드만 | %.3f | %.3f |%n", mean(ndcg(withGenre, q -> ranked.get(q.text()).keyword())), mean(ndcg(nameOnly, q -> ranked.get(q.text()).keyword()))));
        Files.writeString(Path.of("build/eval/names-eval.md"), out);
        System.out.println(out);
    }

    private void indexAll() throws Exception {
        photographers.findAll().forEach(g -> names.put(g.getId(), g.getDisplayName()));
        List<Photo> all = photos.findAll().stream().sorted(java.util.Comparator.comparing(Photo::getId)).toList();
        all.forEach(p -> photoById.put(p.getId(), p));
        for (int from = 0; from < all.size(); from += 50) {
            List<Photo> batch = all.subList(from, Math.min(all.size(), from + 50));
            // IndexingService와 같은 형식(제목 "이름 — 제목", 글 = 색인 글)
            List<EmbeddingClient.Document> docs = batch.stream()
                    .map(p -> new EmbeddingClient.Document(names.get(p.getPhotographerId()) + " — " + p.getTitle(), p.getSearchText())).toList();
            List<float[]> v = EvalSupport.cached(embeddings, docs.stream().map(d -> "doc|" + d.title() + "|" + d.text()).toList(), () -> embeddings.embedDocuments(docs));
            for (int i = 0; i < batch.size(); i++) repo.saveEmbedding(batch.get(i).getId(), v.get(i), embeddings.modelName());
        }
    }

    private void retrieve(String q) throws Exception {
        ranked.put(q, new Ranked(ids(repo.keyword(q, null, null, SearchService.CANDIDATES)),
                ids(repo.vector(EvalSupport.queryVector(embeddings, q), embeddings.modelName(), null, null, SearchService.CANDIDATES))));
    }

    /** 세 질문 유형의 평균이 가장 높은 방식을 고른다(유형마다 문항 수가 달라 유형별 평균의 평균). */
    private String choose(Map<String, Function<SyntheticCatalog.Query, List<Long>>> ways, List<QuerySet> sets, StringBuilder out) {
        out.append("| 방식 | ").append(sets.stream().map(s -> s.name() + " " + s.dev().size()).collect(Collectors.joining(" | "))).append(" | 평균 |\n|---|---|---|---|---|\n");
        String best = null;
        double bestMean = -1;
        for (var w : ways.entrySet()) {
            List<Double> cells = sets.stream().map(s -> mean(ndcg(s.dev(), w.getValue()))).toList();
            double m = mean(cells);
            if (m > bestMean) { bestMean = m; best = w.getKey(); }
            out.append("| ").append(w.getKey()).append(" | ").append(cells.stream().map(c -> String.format("%.3f", c)).collect(Collectors.joining(" | "))).append(String.format(" | %.3f |%n", m));
        }
        return best;
    }

    private List<SyntheticCatalog.Query> measured(List<SyntheticCatalog.Query> queries) {
        return queries.stream().filter(q -> ranked.containsKey(q.text())).toList();
    }

    private void compare(QuerySet s, String oldName, Function<SyntheticCatalog.Query, List<Long>> before,
                         String newName, Function<SyntheticCatalog.Query, List<Long>> after, StringBuilder out) {
        if (s.test().isEmpty()) return;
        Map<String, List<Double>> pair = new LinkedHashMap<>();
        pair.put(newName, ndcg(s.test(), after));
        pair.put(oldName, ndcg(s.test(), before));
        out.append(String.format("%n%s %d: %.3f → %.3f%n", s.name(), s.test().size(), mean(pair.get(oldName)), mean(pair.get(newName))));
        out.append(EvalSupport.pairwise(pair));
    }

    /** 위쪽 사진들의 점수를 채운다. 저장해 둔 것은 다시 계산하지 않고, 30장을 통째로 계산한 때만 시간을 잰다. */
    private void score(SyntheticCatalog.Query q, List<Long> base, OnnxReranker reranker) throws Exception {
        List<String> missing = base.stream().limit(DEEP).map(this::text).distinct().filter(t -> !savedScores.containsKey(q.text() + "\t" + t)).toList();
        if (missing.isEmpty()) return;
        long t = System.nanoTime();
        float[] s = reranker.score(q.text(), missing);
        if (missing.size() == DEEP) rerankMs.add((System.nanoTime() - t) / 1_000_000);
        StringBuilder lines = new StringBuilder();
        for (int i = 0; i < s.length; i++) {
            savedScores.put(q.text() + "\t" + missing.get(i), (double) s[i]);
            lines.append(q.text()).append('\t').append(missing.get(i)).append('\t').append(s[i]).append('\n');
        }
        Files.writeString(SCORES, lines, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
    }

    private List<Long> rerankTop(SyntheticCatalog.Query q, List<Long> base, int n) {
        return base.stream().limit(n).sorted(java.util.Comparator.comparingDouble((Long id) -> -savedScores.get(q.text() + "\t" + text(id)))).toList();
    }

    private String text(Long id) {
        return photoById.get(id).getSearchText().replaceAll("\\s+", " ");
    }

    /** 위쪽만 새 순서로 바꾸고 나머지는 원래 순서 그대로 뒤에 둔다. */
    private static List<Long> withRest(List<Long> head, List<Long> base) {
        LinkedHashSet<Long> out = new LinkedHashSet<>(head);
        out.addAll(base);
        return new ArrayList<>(out);
    }

    private static List<Long> ids(List<SearchRepository.Hit> hits) {
        return hits.stream().map(SearchRepository.Hit::photoId).toList();
    }

    /** 사진 순위를 작가 순위로 바꾸는 규칙은 SearchService.group과 같다(처음 나온 순서). */
    private List<Double> ndcg(List<SyntheticCatalog.Query> queries, Function<SyntheticCatalog.Query, List<Long>> way) {
        return queries.stream().map(q -> RankingMetrics.ndcgAtK(way.apply(q).stream()
                .map(id -> names.get(photoById.get(id).getPhotographerId())).distinct().limit(10).toList(), q.grades(), 10)).toList();
    }

    private static double mean(List<Double> v) {
        return v.stream().mapToDouble(Double::doubleValue).average().orElse(0);
    }
}
