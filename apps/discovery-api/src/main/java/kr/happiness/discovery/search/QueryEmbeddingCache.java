package kr.happiness.discovery.search;

import java.util.LinkedHashMap;
import java.util.Map;
import kr.happiness.discovery.ai.EmbeddingClient;
import org.springframework.stereotype.Component;

/** 같은 질의 임베딩을 다시 부르지 않게(무료 한도·지연). LRU 1,000개. */
@Component
public class QueryEmbeddingCache {
    private final EmbeddingClient embeddings;
    private final Map<String, float[]> cache = new LinkedHashMap<>(256, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, float[]> eldest) {
            return size() > 1_000;
        }
    };

    public QueryEmbeddingCache(EmbeddingClient embeddings) {
        this.embeddings = embeddings;
    }

    public float[] get(String query) {
        String key = query.strip().toLowerCase();
        synchronized (cache) {
            float[] hit = cache.get(key);
            if (hit != null) return hit;
        }
        float[] v = embeddings.embedOne(key, EmbeddingClient.Task.QUERY);
        synchronized (cache) {
            cache.put(key, v);
        }
        return v;
    }
}
