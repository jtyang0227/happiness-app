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
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;
import kr.happiness.discovery.ai.AiUnavailableException;
import kr.happiness.discovery.ai.EmbeddingClient;

/** Gemini 평가 실행기들이 함께 쓰는 것: 임베딩 저장(무료 한도 절약)과 짝 비교. */
final class EvalSupport {
    private static final Path CACHE = Path.of("build/eval/cache");

    private EvalSupport() {}

    static float[] queryVector(EmbeddingClient embeddings, String text) throws Exception {
        String key = text.strip().toLowerCase();
        return cached(embeddings, List.of(queryKey(text)), () -> List.of(embeddings.embedOne(key, EmbeddingClient.Task.QUERY))).getFirst();
    }

    static boolean hasQueryVector(EmbeddingClient embeddings, String text) throws Exception {
        return Files.exists(file(embeddings, queryKey(text)));
    }

    private static String queryKey(String text) {
        return "query|" + text.strip().toLowerCase();
    }

    private static Path file(EmbeddingClient embeddings, String key) throws Exception {
        byte[] hash = MessageDigest.getInstance("SHA-256").digest((embeddings.modelName() + "|" + key).getBytes(StandardCharsets.UTF_8));
        return CACHE.resolve(HexFormat.of().formatHex(hash));
    }

    /** 같은 질문끼리 비교: 평균 차이와 부트스트랩 95% 구간(구간이 0을 품으면 우연일 수 있다). */
    static String pairwise(Map<String, List<Double>> byFormat) {
        StringBuilder sb = new StringBuilder();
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

    /** 저장해 둔 것이 다 있으면 그대로, 아니면 묶음 전체를 부르고 저장한다. 분당 한도는 쉬었다가 두 번까지 다시. */
    static List<float[]> cached(EmbeddingClient embeddings, List<String> keys, Supplier<List<float[]>> call) throws Exception {
        Files.createDirectories(CACHE);
        List<Path> files = new ArrayList<>();
        for (String k : keys) files.add(file(embeddings, k));
        if (files.stream().allMatch(Files::exists)) {
            List<float[]> hit = new ArrayList<>();
            for (Path f : files) hit.add(read(f));
            return hit;
        }
        for (int attempt = 0; ; attempt++) {
            try {
                List<float[]> vectors = call.get();
                for (int i = 0; i < files.size(); i++) write(files.get(i), vectors.get(i));
                Thread.sleep(files.size() > 1 ? 31_000 : 650); // 분당 100건 한도에 맞춘다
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
