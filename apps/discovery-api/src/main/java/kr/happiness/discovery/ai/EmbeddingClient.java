package kr.happiness.discovery.ai;

import java.util.List;

public interface EmbeddingClient {
    int DIMENSIONS = 768;

    enum Task { DOCUMENT, QUERY }

    /** L2 정규화된 768차원 벡터. */
    List<float[]> embed(List<String> texts, Task task);

    default float[] embedOne(String text, Task task) {
        return embed(List.of(text), task).getFirst();
    }

    /** 색인에 기록하는 모델 이름. 질의와 문서는 같은 모델이어야 한다. */
    String modelName();

    static float[] normalize(float[] v) {
        double sum = 0;
        for (float x : v) sum += (double) x * x;
        double n = Math.sqrt(sum);
        if (n == 0) return v;
        float[] out = new float[v.length];
        for (int i = 0; i < v.length; i++) out[i] = (float) (v[i] / n);
        return out;
    }
}
