package kr.happiness.discovery.search;

import java.util.List;

public record SearchResult(String mode, String embeddingModel, long tookMs, List<PhotographerHit> photographers) {
    public record PhotographerHit(long id, String displayName, String region, String specialties, int basePrice,
                                  double score, List<PhotoHit> photos) {}

    public record PhotoHit(long id, String title, String genre, String mood) {}
}
