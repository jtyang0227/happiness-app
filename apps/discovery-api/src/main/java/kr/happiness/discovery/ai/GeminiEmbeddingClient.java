package kr.happiness.discovery.ai;

import java.util.ArrayList;
import java.util.LinkedHashMap;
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
        return call(texts.stream().map(t -> request(t, null, taskType)).toList());
    }

    /** 공식 문서: RETRIEVAL_DOCUMENT에 title을 주면 검색용 임베딩 품질이 좋아진다. */
    @Override
    public List<float[]> embedDocuments(List<Document> docs) {
        return call(docs.stream().map(d -> request(d.text(), d.title(), "RETRIEVAL_DOCUMENT")).toList());
    }

    private Map<String, Object> request(String text, String title, String taskType) {
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("model", "models/" + model);
        r.put("content", Map.of("parts", List.of(Map.of("text", AiGuard.redactPii(text)))));
        r.put("taskType", taskType);
        if (title != null && !title.isBlank()) r.put("title", AiGuard.redactPii(title));
        r.put("outputDimensionality", DIMENSIONS);
        return r;
    }

    private List<float[]> call(List<Map<String, Object>> requests) {
        List<float[]> out = new ArrayList<>(requests.size());
        for (int from = 0; from < requests.size(); from += BATCH) {
            List<Map<String, Object>> chunk = requests.subList(from, Math.min(requests.size(), from + BATCH));
            JsonNode res = http.post(model, "batchEmbedContents", Map.of("requests", chunk));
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

    /** 색인 방식이 바뀌면(제목 추가) 기존 색인을 다시 만들도록 이름에 판을 붙인다. 질의도 같은 이름으로 거른다. */
    @Override
    public String modelName() {
        return model + "+title";
    }
}
