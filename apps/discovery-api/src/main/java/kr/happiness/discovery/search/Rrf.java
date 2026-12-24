package kr.happiness.discovery.search;

import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Reciprocal Rank Fusion(Cormack et al. 2009). 순위만 쓰므로 BM25 점수와 코사인 유사도처럼 스케일이 다른 점수를 합칠 수 있다.
 * score(d) = Σ 1 / (k + rank_i(d)), rank는 1부터.
 */
public final class Rrf {
    public static final int DEFAULT_K = 60;

    private Rrf() {}

    public static LinkedHashMap<Long, Double> fuse(List<List<Long>> rankings, int k) {
        return fuse(rankings, java.util.Collections.nCopies(rankings.size(), 1.0), k);
    }

    /** 가중 RRF: score(d) = Σ w_i / (k + rank_i(d)). 가중치는 평가 세트의 개발 절반에서 고른다(EVAL.md). */
    public static LinkedHashMap<Long, Double> fuse(List<List<Long>> rankings, List<Double> weights, int k) {
        Map<Long, Double> scores = new HashMap<>();
        Map<Long, Integer> firstSeen = new HashMap<>();
        int order = 0;
        for (int r = 0; r < rankings.size(); r++) {
            List<Long> ranking = rankings.get(r);
            double w = weights.get(r);
            for (int i = 0; i < ranking.size(); i++) {
                Long id = ranking.get(i);
                scores.merge(id, w / (k + i + 1), Double::sum);
                firstSeen.putIfAbsent(id, order++);
            }
        }
        LinkedHashMap<Long, Double> out = new LinkedHashMap<>();
        scores.entrySet().stream()
                .sorted(Comparator.<Map.Entry<Long, Double>>comparingDouble(Map.Entry::getValue).reversed()
                        .thenComparing(e -> firstSeen.get(e.getKey())))
                .forEach(e -> out.put(e.getKey(), e.getValue()));
        return out;
    }
}
