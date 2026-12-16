package kr.happiness.discovery.search;

import java.util.List;
import kr.happiness.discovery.ai.AiUnavailableException;
import kr.happiness.discovery.ai.EmbeddingClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * 임베딩 색인. 외부 호출은 DB 트랜잭션 밖에서 하고(커넥션을 붙잡지 않게), 실패하면 FAILED로 두었다가 배치가 다시 한다.
 */
@Service
public class IndexingService {
    private static final Logger log = LoggerFactory.getLogger(IndexingService.class);
    private static final int BATCH = 50; // 무료 등급은 분당 100건(배치 안 글 하나 = 1건) — 한 번에 반만 써서 질의 임베딩 몫을 남긴다

    private final SearchRepository repo;
    private final PhotoRepository photos;
    private final EmbeddingClient embeddings;

    public IndexingService(SearchRepository repo, PhotoRepository photos, EmbeddingClient embeddings) {
        this.repo = repo;
        this.photos = photos;
        this.embeddings = embeddings;
    }

    /** 대기 중인 사진을 모두 색인하고 처리한 수를 돌려준다. */
    public int indexPending() {
        int total = 0;
        while (true) {
            List<Long> ids = repo.findPhotosNeedingEmbedding(embeddings.modelName(), BATCH);
            if (ids.isEmpty()) return total;
            List<Photo> batch = photos.findByIdIn(ids);
            try {
                List<float[]> vectors = embeddings.embed(batch.stream().map(Photo::getSearchText).toList(), EmbeddingClient.Task.DOCUMENT);
                for (int i = 0; i < batch.size(); i++) {
                    repo.saveEmbedding(batch.get(i).getId(), vectors.get(i), embeddings.modelName());
                }
                total += batch.size();
            } catch (AiUnavailableException e) {
                log.warn("embedding batch failed ({} photos): {}", batch.size(), e.getMessage());
                repo.markEmbeddingFailed(ids);
                return total;
            }
        }
    }

    @Scheduled(fixedDelayString = "${discovery.search.index-interval-ms:30000}", initialDelay = 10_000)
    void scheduledIndex() {
        int n = indexPending();
        if (n > 0) log.info("indexed {} photos with {}", n, embeddings.modelName());
    }
}
