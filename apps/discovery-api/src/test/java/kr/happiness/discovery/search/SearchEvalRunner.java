package kr.happiness.discovery.search;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import kr.happiness.discovery.IntegrationTest;
import kr.happiness.discovery.ai.EmbeddingClient;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;

/**
 * 실제 임베딩 모델(Gemini 무료 등급)로 잰 평가. CI에서는 돌지 않는다.
 * 실행: DISCOVERY_EVAL=1 GEMINI_API_KEY=... ./gradlew test --tests '*SearchEvalRunner'
 * 결과: build/eval/search-eval.md → docs/EVAL.md로 옮겨 적는다.
 */
@EnabledIfEnvironmentVariable(named = "DISCOVERY_EVAL", matches = "1")
@TestPropertySource(properties = {"discovery.ai.disabled=false", "discovery.ai.api-key=${GEMINI_API_KEY:}"})
class SearchEvalRunner extends IntegrationTest {
    @Autowired JdbcClient jdbc;
    @Autowired PhotographerRepository photographers;
    @Autowired CatalogService catalog;
    @Autowired IndexingService indexing;
    @Autowired SearchService search;
    @Autowired EmbeddingClient embeddings;
    @Autowired QueryEmbeddingCache queryEmbeddings;
    @Autowired SearchRepository repo;
    @Autowired javax.sql.DataSource dataSource;

    @Test
    void evaluate() throws Exception {
        SyntheticCatalog data = SearchEval.seed(jdbc, photographers, catalog, indexing);
        // 무료 등급은 분당 요청 수 제한(배치 안의 글 하나가 요청 하나) → 다 색인될 때까지 1분씩 쉬며 이어서.
        for (int round = 0; round < 15; round++) {
            Integer left = jdbc.sql("SELECT count(*) FROM photos WHERE embedding_status <> 'READY'").query(Integer.class).single();
            if (left == 0) break;
            Thread.sleep(65_000);
            indexing.indexPending();
        }
        Integer notReady = jdbc.sql("SELECT count(*) FROM photos WHERE embedding_status <> 'READY'").query(Integer.class).single();
        // 색인이 덜 된 채로 재면 벡터 점수가 낮게 나와 잘못된 결론이 된다(무료 등급 한도에 걸렸을 때) → 멈춘다.
        org.junit.jupiter.api.Assertions.assertEquals(0, notReady, "색인 안 된 사진이 남아 평가를 멈춤(무료 한도)");
        // 질의 임베딩도 미리 캐시에 채운다(지연 측정은 검색 자체, 임베딩 API 왕복은 따로 잰다).
        java.util.List<Long> apiMs = new java.util.ArrayList<>();
        for (var q : java.util.stream.Stream.concat(data.queries.stream(), data.exactQueries.stream()).toList()) {
            for (int attempt = 0; ; attempt++) {
                try {
                    long t = System.nanoTime();
                    queryEmbeddings.get(q.text());
                    apiMs.add((System.nanoTime() - t) / 1_000_000);
                    break;
                } catch (kr.happiness.discovery.ai.AiUnavailableException e) {
                    if (attempt >= 5) throw e;
                    Thread.sleep(65_000);
                }
            }
        }
        // 가중치는 개발 절반(질문 1~20)에서 고르고, 성적은 보지 않은 시험 절반(21~40)으로 낸다(같은 세트로 고르고 재면 점수가 부풀려진다).
        var dev = data.queries.subList(0, 20);
        var test = data.queries.subList(20, 40);
        var exactDev = data.exactQueries.subList(0, 10);
        var exactTest = data.exactQueries.subList(10, 20);
        // 2글자 가중치(0 = 끔) × 키워드 가중치를 개발 절반에서 함께 고른다. 질의 임베딩은 캐시돼 있어 API를 더 부르지 않는다.
        StringBuilder tuning = new StringBuilder("\n#### 가중치 고르기(개발 절반, 하이브리드 nDCG@10 — 두 질문 유형 평균)\n| 2글자 가중치 | 키워드 가중치 | 바꿔 말하기 | 정확한 말 | 평균 |\n|---|---|---|---|---|\n");
        double[] bestByBigram = new double[3];
        double[] bestScoreByBigram = {-1, -1, -1};
        double[] bigramWeights = {0, 1, 2};
        for (int bi = 0; bi < bigramWeights.length; bi++) {
            repo.setBigramWeight(bigramWeights[bi]);
            for (double w : new double[]{1.0, 0.7, 0.5, 0.3, 0.2}) {
                search.setKeywordWeight(w);
                double a = SearchEval.run(dev, search).get(SearchMode.HYBRID).ndcg10();
                double b = SearchEval.run(exactDev, search).get(SearchMode.HYBRID).ndcg10();
                double s = (a + b) / 2;
                tuning.append(String.format("| %.0f | %.1f | %.3f | %.3f | %.3f |%n", bigramWeights[bi], w, a, b, s));
                if (s > bestScoreByBigram[bi]) { bestScoreByBigram[bi] = s; bestByBigram[bi] = w; }
            }
        }
        int bestBi = 0;
        for (int bi = 1; bi < bigramWeights.length; bi++) if (bestScoreByBigram[bi] > bestScoreByBigram[bestBi]) bestBi = bi;
        double best = bestByBigram[bestBi];
        var regionTest = SearchEval.regionFiltered(data, test);

        // 비교용: 2글자 끔(그때 가장 좋은 키워드 가중치)
        repo.setBigramWeight(0);
        search.setKeywordWeight(bestByBigram[0]);
        String off = SearchEval.table("[2글자 끔, 키워드 가중치 " + bestByBigram[0] + "] 바꿔 말하기 시험 절반 20문항", SearchEval.run(test, search))
                + "\n" + SearchEval.table("[2글자 끔] 정확한 말 시험 절반 10문항", SearchEval.run(exactTest, search));

        repo.setBigramWeight(bigramWeights[bestBi]);
        search.setKeywordWeight(best);
        Map<SearchMode, SearchEval.Metrics> m = SearchEval.run(test, search);
        Map<SearchMode, SearchEval.Metrics> ex = SearchEval.run(exactTest, search);
        Map<SearchMode, SearchEval.Metrics> rg = SearchEval.runRegion(regionTest, search);
        // 큰 표처럼 벡터 색인이 순서를 정하게 했을 때 지역 필터: pgvector 0.8 기본값 vs 이번 설정
        String forced = SearchEval.withIndexScan(jdbc, dataSource, () -> {
            repo.setVectorTuning(false);
            String a = SearchEval.table("[색인 강제, 0.8 기본값(후보 40·반복 스캔 끔)] 지역 필터 20문항", SearchEval.runRegion(regionTest, search));
            repo.setVectorTuning(true);
            return a + "\n" + SearchEval.table("[색인 강제, 후보 100·반복 스캔] 지역 필터 20문항", SearchEval.runRegion(regionTest, search));
        });
        String table = SearchEval.table(embeddings.modelName() + " — 바꿔 말하기 질문, 시험 절반 20문항 (2글자 " + bigramWeights[bestBi] + ", 키워드 " + best + ")", m)
                + "\n" + SearchEval.table(embeddings.modelName() + " — 정확한 말(작가 이름) 질문, 시험 절반 10문항", ex)
                + "\n" + SearchEval.table(embeddings.modelName() + " — 지역 필터 질문(바꿔 말하기 시험 절반 + 정답 작가 지역), 20문항", rg)
                + "\n" + off + "\n" + forced + tuning
                + String.format("%n질의 임베딩 API 왕복(캐시 전): p50 %d ms · p95 %d ms%n",
                RankingMetrics.percentile(apiMs, 0.5), RankingMetrics.percentile(apiMs, 0.95));
        System.out.println(table);
        Files.createDirectories(Path.of("build/eval"));
        Files.writeString(Path.of("build/eval/search-eval.md"), table);
    }
}
