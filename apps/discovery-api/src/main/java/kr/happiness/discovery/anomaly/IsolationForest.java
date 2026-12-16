package kr.happiness.discovery.anomaly;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/**
 * Isolation Forest(Liu·Ting·Zhou 2008)를 직접 구현. 이상한 점은 무작위 분할 몇 번 만에 혼자 떨어진다 →
 * 평균 경로가 짧을수록 점수(0~1)가 높다. 라벨 없이 "평소 모습"만으로 학습한다. 외부 라이브러리 없음.
 */
public final class IsolationForest {
    private final List<Node> trees = new ArrayList<>();
    private final int sampleSize;

    private sealed interface Node permits Split, Leaf {}

    private record Split(int feature, double value, Node left, Node right) implements Node {}

    private record Leaf(int size) implements Node {}

    private IsolationForest(int sampleSize) {
        this.sampleSize = sampleSize;
    }

    public static IsolationForest fit(double[][] data, int trees, int sampleSize, long seed) {
        if (data.length == 0) throw new IllegalArgumentException("no data");
        int psi = Math.min(sampleSize, data.length);
        IsolationForest f = new IsolationForest(psi);
        Random rnd = new Random(seed);
        int heightLimit = (int) Math.ceil(Math.log(psi) / Math.log(2));
        for (int t = 0; t < trees; t++) {
            double[][] sample = new double[psi][];
            for (int i = 0; i < psi; i++) sample[i] = data[rnd.nextInt(data.length)];
            f.trees.add(build(sample, 0, heightLimit, rnd));
        }
        return f;
    }

    /** 0~1. 0.5 근처는 평범, 1에 가까울수록 이상. */
    public double score(double[] x) {
        double total = 0;
        for (Node n : trees) total += pathLength(x, n, 0);
        return Math.pow(2, -(total / trees.size()) / c(sampleSize));
    }

    private static Node build(double[][] rows, int depth, int limit, Random rnd) {
        if (depth >= limit || rows.length <= 1) return new Leaf(rows.length);
        int dims = rows[0].length;
        // 값이 다 같은 특징은 건너뛰고 나눌 수 있는 특징을 고른다
        for (int attempt = 0; attempt < dims * 2; attempt++) {
            int q = rnd.nextInt(dims);
            double min = Double.MAX_VALUE, max = -Double.MAX_VALUE;
            for (double[] r : rows) {
                min = Math.min(min, r[q]);
                max = Math.max(max, r[q]);
            }
            if (max <= min) continue;
            double p = min + rnd.nextDouble() * (max - min);
            List<double[]> l = new ArrayList<>(), rr = new ArrayList<>();
            for (double[] r : rows) (r[q] < p ? l : rr).add(r);
            return new Split(q, p, build(l.toArray(double[][]::new), depth + 1, limit, rnd),
                    build(rr.toArray(double[][]::new), depth + 1, limit, rnd));
        }
        return new Leaf(rows.length);
    }

    private static double pathLength(double[] x, Node n, int depth) {
        return switch (n) {
            case Leaf leaf -> depth + c(leaf.size());
            case Split s -> pathLength(x, x[s.feature()] < s.value() ? s.left() : s.right(), depth + 1);
        };
    }

    /** n개짜리 이진 탐색 트리에서 실패한 탐색의 평균 경로 길이. */
    static double c(int n) {
        if (n <= 1) return 0;
        if (n == 2) return 1;
        double h = Math.log(n - 1) + 0.5772156649;
        return 2 * h - 2.0 * (n - 1) / n;
    }
}
