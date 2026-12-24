package kr.happiness.discovery.search;

import java.util.List;
import java.util.Map;

/** 정보 검색 표준 지표. relevance는 이름 → 등급(0이면 무관). */
public final class RankingMetrics {
    private RankingMetrics() {}

    public static double recallAtK(List<String> ranked, Map<String, Integer> rel, int k) {
        if (rel.isEmpty()) return 0;
        long hit = ranked.stream().limit(k).filter(rel::containsKey).count();
        return (double) hit / Math.min(k, rel.size());
    }

    public static double ndcgAtK(List<String> ranked, Map<String, Integer> rel, int k) {
        double dcg = 0;
        for (int i = 0; i < Math.min(k, ranked.size()); i++) {
            int g = rel.getOrDefault(ranked.get(i), 0);
            dcg += (Math.pow(2, g) - 1) / (Math.log(i + 2) / Math.log(2));
        }
        List<Integer> ideal = rel.values().stream().sorted((a, b) -> b - a).limit(k).toList();
        double idcg = 0;
        for (int i = 0; i < ideal.size(); i++) idcg += (Math.pow(2, ideal.get(i)) - 1) / (Math.log(i + 2) / Math.log(2));
        return idcg == 0 ? 0 : dcg / idcg;
    }

    public static double reciprocalRank(List<String> ranked, Map<String, Integer> rel) {
        for (int i = 0; i < ranked.size(); i++) if (rel.containsKey(ranked.get(i))) return 1.0 / (i + 1);
        return 0;
    }

    public static long percentile(List<Long> values, double p) {
        List<Long> sorted = values.stream().sorted().toList();
        int idx = (int) Math.ceil(p * sorted.size()) - 1;
        return sorted.get(Math.max(0, Math.min(idx, sorted.size() - 1)));
    }
}
