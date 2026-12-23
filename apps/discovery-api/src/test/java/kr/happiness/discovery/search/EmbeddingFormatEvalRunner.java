package kr.happiness.discovery.search;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BiFunction;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import kr.happiness.discovery.IntegrationTest;
import kr.happiness.discovery.ai.AiUnavailableException;
import kr.happiness.discovery.ai.EmbeddingClient;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.mockito.Mockito;

/**
 * 임베딩에 보내는 글의 형식만 바꿔 비교한다(작가 이름을 어디에 둘까). 키워드 색인 글은 모든 형식에서 같다.
 * 실행: DISCOVERY_EVAL=format GEMINI_API_KEY=... ./gradlew test --tests '*EmbeddingFormatEvalRunner'
 * 임베딩은 build/eval/cache에 저장해, 무료 한도에 걸려도 다시 돌리면 남은 것만 부른다. 결과: build/eval/format-eval.md
 */
@EnabledIfEnvironmentVariable(named = "DISCOVERY_EVAL", matches = "format")
@TestPropertySource(properties = {"discovery.ai.disabled=false", "discovery.ai.api-key=${GEMINI_API_KEY:}"})
class EmbeddingFormatEvalRunner extends IntegrationTest {
    private static final Path CACHE = Path.of("build/eval/cache");
    private static final int BATCH = 50;

    @Autowired JdbcClient jdbc;
    @Autowired PhotographerRepository photographers;
    @Autowired PhotoRepository photos;
    @Autowired CatalogService catalog;
    @Autowired SearchService search;
    @Autowired SearchRepository repo;
    @Autowired EmbeddingClient embeddings;
    @MockitoBean QueryEmbeddingCache queryEmbeddings;

    @Test
    void compareFormats() throws Exception {
        SyntheticCatalog data = SearchEval.seedOnly(jdbc, photographers, catalog);
        Map<Long, String> names = photographers.findAll().stream().collect(Collectors.toMap(Photographer::getId, Photographer::getDisplayName));
        List<Photo> all = photos.findAll().stream().sorted(java.util.Comparator.comparing(Photo::getId)).toList();

        Map<String, float[]> queryVectors = new LinkedHashMap<>();
        for (var q : Stream.concat(data.queries.stream(), data.exactQueries.stream()).toList()) {
            String key = q.text().strip().toLowerCase();
            queryVectors.put(q.text(), cached(List.of("query|" + key), () -> List.of(embeddings.embedOne(key, EmbeddingClient.Task.QUERY))).getFirst());
        }
        Mockito.when(queryEmbeddings.get(Mockito.anyString())).thenAnswer(i -> {
            float[] v = queryVectors.get(i.<String>getArgument(0));
            if (v == null) throw new IllegalStateException("준비 안 된 질의: " + i.getArgument(0));
            return v;
        });

        // 색인 글은 "작가 이름 + 나머지"라서 앞의 이름만 떼면 나머지가 된다.
        Map<String, BiFunction<String, Photo, EmbeddingClient.Document>> formats = new LinkedHashMap<>();
        formats.put("이름을 제목에만", (n, p) -> new EmbeddingClient.Document(n + " — " + p.getTitle(), p.getSearchText().substring(n.length()).strip()));
        formats.put("이름 없음", (n, p) -> new EmbeddingClient.Document(p.getTitle(), p.getSearchText().substring(n.length()).strip()));
        formats.put("지금(제목·글 모두)", (n, p) -> new EmbeddingClient.Document(n + " — " + p.getTitle(), p.getSearchText()));
        formats.put("제목 안 줌, 이름은 글에만", (n, p) -> new EmbeddingClient.Document(null, p.getSearchText()));
        formats.put("제목 안 줌, 이름 없음(1단계 전)", (n, p) -> new EmbeddingClient.Document(null, p.getSearchText().substring(n.length()).strip()));

        StringBuilder out = new StringBuilder();
        Map<String, List<Double>> vectorNdcg = new LinkedHashMap<>();
        for (var f : formats.entrySet()) {
            try {
                index(all, names, f.getValue());
            } catch (AiUnavailableException e) {
                out.append("\n## ").append(f.getKey()).append("\n측정 못 함: ").append(e.getMessage()).append('\n');
                continue;
            }
            vectorNdcg.put(f.getKey(), data.queries.stream().map(q -> ndcg(q, SearchMode.VECTOR)).toList());
            out.append(report(f.getKey(), data));
        }
        out.append(pairwise(vectorNdcg));
        Files.createDirectories(Path.of("build/eval"));
        Files.writeString(Path.of("build/eval/format-eval.md"), out);
        System.out.println(out);
    }

    /** 형식마다 키워드 가중치를 개발 절반에서 고르고 시험 절반으로 성적을 낸다. 벡터 단독은 고를 값이 없어 40문항 전부로도 잰다. */
    private String report(String name, SyntheticCatalog data) {
        var dev = data.queries.subList(0, 20);
        var exactDev = data.exactQueries.subList(0, 10);
        StringBuilder sb = new StringBuilder("\n## " + name + "\n개발 절반 하이브리드 nDCG(바꿔 말하기/정확한 말): ");
        double best = -1, weight = 0;
        for (double w : new double[]{1.0, 0.7, 0.5, 0.3, 0.2}) {
            search.setKeywordWeight(w);
            double a = SearchEval.run(dev, search).get(SearchMode.HYBRID).ndcg10();
            double b = SearchEval.run(exactDev, search).get(SearchMode.HYBRID).ndcg10();
            sb.append(String.format("%.1f→%.3f/%.3f  ", w, a, b));
            if ((a + b) / 2 > best) { best = (a + b) / 2; weight = w; }
        }
        for (double w : weight == 0.2 ? new double[]{0.2} : new double[]{weight, 0.2}) {
            search.setKeywordWeight(w);
            sb.append("\n\n").append(SearchEval.table("바꿔 말하기 시험 20 (키워드 " + w + ")", SearchEval.run(data.queries.subList(20, 40), search)));
            sb.append(SearchEval.table("정확한 말 시험 10 (키워드 " + w + ")", SearchEval.run(data.exactQueries.subList(10, 20), search)));
        }
        sb.append(SearchEval.table("바꿔 말하기 전체 40 — 벡터 줄만 본다", SearchEval.run(data.queries, search)));
        sb.append(SearchEval.table("정확한 말 전체 20 — 벡터 줄만 본다", SearchEval.run(data.exactQueries, search)));
        return sb.toString();
    }

    private double ndcg(SyntheticCatalog.Query q, SearchMode mode) {
        var names = search.search(q.text(), null, null, mode, 10).photographers().stream().map(SearchResult.PhotographerHit::displayName).toList();
        return RankingMetrics.ndcgAtK(names, q.grades(), 10);
    }

    /** 같은 질문끼리 비교: 평균 차이와 부트스트랩 95% 구간(구간이 0을 품으면 우연일 수 있다). */
    private static String pairwise(Map<String, List<Double>> byFormat) {
        StringBuilder sb = new StringBuilder("\n## 벡터 단독, 바꿔 말하기 40문항 짝 비교(nDCG 차이)\n");
        List<String> keys = List.copyOf(byFormat.keySet());
        for (int a = 0; a < keys.size(); a++) for (int b = a + 1; b < keys.size(); b++) {
            List<Double> x = byFormat.get(keys.get(a)), y = byFormat.get(keys.get(b));
            double[] d = new double[x.size()];
            for (int i = 0; i < d.length; i++) d[i] = x.get(i) - y.get(i);
            java.util.Random r = new java.util.Random(1);
            double[] means = new double[10_000];
            for (int s = 0; s < means.length; s++) {
                double sum = 0;
                for (int i = 0; i < d.length; i++) sum += d[r.nextInt(d.length)];
                means[s] = sum / d.length;
            }
            java.util.Arrays.sort(means);
            sb.append(String.format("- %s − %s: %+.4f (95%% %+.4f ~ %+.4f), 나음 %d · 같음 %d · 못함 %d%n", keys.get(a), keys.get(b),
                    java.util.Arrays.stream(d).average().orElse(0), means[250], means[9_749],
                    java.util.Arrays.stream(d).filter(v -> v > 1e-9).count(), java.util.Arrays.stream(d).filter(v -> Math.abs(v) <= 1e-9).count(),
                    java.util.Arrays.stream(d).filter(v -> v < -1e-9).count()));
        }
        return sb.toString();
    }

    private void index(List<Photo> all, Map<Long, String> names, BiFunction<String, Photo, EmbeddingClient.Document> format) throws Exception {
        for (int from = 0; from < all.size(); from += BATCH) {
            List<Photo> batch = all.subList(from, Math.min(all.size(), from + BATCH));
            List<EmbeddingClient.Document> docs = batch.stream().map(p -> format.apply(names.get(p.getPhotographerId()), p)).toList();
            List<float[]> vectors = cached(docs.stream().map(d -> "doc|" + d.title() + "|" + d.text()).toList(), () -> embeddings.embedDocuments(docs));
            for (int i = 0; i < batch.size(); i++) repo.saveEmbedding(batch.get(i).getId(), vectors.get(i), embeddings.modelName());
        }
    }

    /** 저장해 둔 것이 다 있으면 그대로, 아니면 묶음 전체를 부르고 저장한다. 분당 한도는 쉬었다가 두 번까지 다시. */
    private List<float[]> cached(List<String> keys, java.util.function.Supplier<List<float[]>> call) throws Exception {
        Files.createDirectories(CACHE);
        List<Path> files = new ArrayList<>();
        for (String k : keys) {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest((embeddings.modelName() + "|" + k).getBytes(StandardCharsets.UTF_8));
            files.add(CACHE.resolve(HexFormat.of().formatHex(hash)));
        }
        if (files.stream().allMatch(Files::exists)) {
            List<float[]> hit = new ArrayList<>();
            for (Path f : files) hit.add(read(f));
            return hit;
        }
        for (int attempt = 0; ; attempt++) {
            try {
                List<float[]> vectors = call.get();
                for (int i = 0; i < files.size(); i++) write(files.get(i), vectors.get(i));
                if (files.size() > 1) Thread.sleep(31_000); // 분당 100건 한도에 맞춘다
                return vectors;
            } catch (AiUnavailableException e) {
                if (attempt >= 2) throw e;
                Thread.sleep(65_000);
            }
        }
    }

    private static float[] read(Path f) throws IOException {
        try (var in = new DataInputStream(new java.io.BufferedInputStream(Files.newInputStream(f)))) {
            float[] v = new float[EmbeddingClient.DIMENSIONS];
            for (int i = 0; i < v.length; i++) v[i] = in.readFloat();
            return v;
        }
    }

    private static void write(Path f, float[] v) throws IOException {
        try (var out = new DataOutputStream(new java.io.BufferedOutputStream(Files.newOutputStream(f)))) {
            for (float x : v) out.writeFloat(x);
        }
    }
}
