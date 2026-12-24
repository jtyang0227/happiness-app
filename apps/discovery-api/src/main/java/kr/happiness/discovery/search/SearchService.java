package kr.happiness.discovery.search;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import kr.happiness.discovery.ai.AiUnavailableException;
import kr.happiness.discovery.ai.EmbeddingClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

@Service
public class SearchService {
    private static final Logger log = LoggerFactory.getLogger(SearchService.class);
    static final int CANDIDATES = 50;
    static final int PHOTOS_PER_PHOTOGRAPHER = 3;

    private final SearchRepository repo;
    private final QueryEmbeddingCache queryEmbeddings;
    private final EmbeddingClient embeddings;
    private final PhotographerRepository photographers;
    private final PhotoRepository photos;
    private volatile double keywordWeight;

    public SearchService(SearchRepository repo, QueryEmbeddingCache queryEmbeddings, EmbeddingClient embeddings,
                         PhotographerRepository photographers, PhotoRepository photos,
                         @org.springframework.beans.factory.annotation.Value("${discovery.search.keyword-weight:1.0}") double keywordWeight) {
        this.keywordWeight = keywordWeight;
        this.repo = repo;
        this.queryEmbeddings = queryEmbeddings;
        this.embeddings = embeddings;
        this.photographers = photographers;
        this.photos = photos;
    }

    public SearchResult search(String rawQuery, String region, String genre, SearchMode mode, int rawSize) {
        long start = System.nanoTime();
        String q = rawQuery == null ? "" : rawQuery.replace('\0', ' ').strip(); // PostgreSQL 글자에는 NUL을 넣을 수 없다
        if (q.length() > 200) q = q.substring(0, 200);
        int size = Math.clamp(rawSize, 1, 50);
        if (q.isEmpty()) return new SearchResult(mode.name(), embeddings.modelName(), 0, List.of());

        List<Long> ranked = switch (mode) {
            case KEYWORD -> ids(repo.keyword(q, region, genre, CANDIDATES));
            case VECTOR -> ids(vectorOrEmpty(q, region, genre));
            case HYBRID -> {
                List<Long> kw = ids(repo.keyword(q, region, genre, CANDIDATES));
                List<Long> vec = ids(vectorOrEmpty(q, region, genre));
                yield new ArrayList<>(Rrf.fuse(List.of(kw, vec), List.of(keywordWeight, 1.0), Rrf.DEFAULT_K).keySet());
            }
        };
        List<SearchResult.PhotographerHit> grouped = group(ranked, size);
        long tookMs = (System.nanoTime() - start) / 1_000_000;
        log.info("search mode={} qLen={} results={} tookMs={}", mode, q.length(), grouped.size(), tookMs);
        return new SearchResult(mode.name(), embeddings.modelName(), tookMs, grouped);
    }

    /** 평가에서 가중치를 바꿔 보기 위한 것(운영은 설정값). */
    void setKeywordWeight(double w) { this.keywordWeight = w; }

    /** 임베딩 장애 시 하이브리드는 키워드만으로 계속(기능이 멈추지 않게). */
    private List<SearchRepository.Hit> vectorOrEmpty(String q, String region, String genre) {
        try {
            return repo.vector(queryEmbeddings.get(q), embeddings.modelName(), region, genre, CANDIDATES);
        } catch (AiUnavailableException e) {
            log.warn("query embedding unavailable: {}", e.getMessage());
            return List.of();
        }
    }

    /** 사진 순위 → 작가 순위. 작가 점수 = 가장 높은 사진의 순위 점수(1/rank), 대표 사진 최대 3장. */
    private List<SearchResult.PhotographerHit> group(List<Long> rankedPhotoIds, int size) {
        if (rankedPhotoIds.isEmpty()) return List.of();
        Map<Long, Photo> photoById = photos.findByIdIn(rankedPhotoIds).stream()
                .collect(Collectors.toMap(Photo::getId, Function.identity()));
        LinkedHashMap<Long, List<Photo>> byPhotographer = new LinkedHashMap<>();
        Map<Long, Double> score = new LinkedHashMap<>();
        for (int i = 0; i < rankedPhotoIds.size(); i++) {
            Photo p = photoById.get(rankedPhotoIds.get(i));
            if (p == null) continue;
            List<Photo> list = byPhotographer.computeIfAbsent(p.getPhotographerId(), k -> new ArrayList<>());
            score.putIfAbsent(p.getPhotographerId(), 1.0 / (i + 1));
            if (list.size() < PHOTOS_PER_PHOTOGRAPHER) list.add(p);
        }
        List<Long> topIds = byPhotographer.keySet().stream().limit(size).toList();
        Map<Long, Photographer> owners = photographers.findAllById(topIds).stream()
                .collect(Collectors.toMap(Photographer::getId, Function.identity()));
        List<SearchResult.PhotographerHit> out = new ArrayList<>();
        for (Long id : topIds) {
            Photographer g = owners.get(id);
            if (g == null) continue;
            out.add(new SearchResult.PhotographerHit(g.getId(), g.getDisplayName(), g.getRegion(), g.getSpecialties(),
                    g.getBasePrice(), Math.round(score.get(id) * 10_000) / 10_000.0,
                    byPhotographer.get(id).stream().map(p -> new SearchResult.PhotoHit(p.getId(), p.getTitle(), p.getGenre(), p.getMood())).toList()));
        }
        return out;
    }

    private static List<Long> ids(List<SearchRepository.Hit> hits) {
        return hits.stream().map(SearchRepository.Hit::photoId).toList();
    }
}
