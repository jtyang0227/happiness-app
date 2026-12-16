package kr.happiness.discovery.ai;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import tools.jackson.databind.JsonNode;

/** gemini-embedding-001(무료 등급), 768차원으로 잘라 받고 다시 정규화(공식 문서: 3072 미만은 정규화 필요). */
public class GeminiEmbeddingClient implements EmbeddingClient {
    private static final int BATCH = 100;
    private final GeminiHttp http;
    private final String model;

    public GeminiEmbeddingClient(GeminiHttp http, String model) {
        this.http = http;
        this.model = model;
    }

    @Override
    public List<float[]> embed(List<String> texts, Task task) {
        String taskType = task == Task.QUERY ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT";
        List<float[]> out = new ArrayList<>(texts.size());
        for (int from = 0; from < texts.size(); from += BATCH) {
            List<String> chunk = texts.subList(from, Math.min(texts.size(), from + BATCH));
            var requests = chunk.stream().map(t -> Map.of(
                    "model", "models/" + model,
                    "content", Map.of("parts", List.of(Map.of("text", AiGuard.redactPii(t)))),
                    "taskType", taskType,
                    "outputDimensionality", DIMENSIONS)).toList();
            JsonNode res = http.post(model, "batchEmbedContents", Map.of("requests", requests));
            JsonNode embeddings = res.path("embeddings");
            if (embeddings.size() != chunk.size()) throw new AiUnavailableException("embedding count mismatch");
            for (JsonNode e : embeddings) {
                JsonNode values = e.path("values");
                if (values.size() != DIMENSIONS) throw new AiUnavailableException("embedding size " + values.size());
                float[] v = new float[DIMENSIONS];
                for (int i = 0; i < DIMENSIONS; i++) v[i] = (float) values.get(i).asDouble();
                out.add(EmbeddingClient.normalize(v));
            }
        }
        return out;
    }

    @Override
    public String modelName() {
        return model;
    }
}
