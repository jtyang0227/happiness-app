package kr.happiness.discovery.ai;

import java.util.List;

public interface EmbeddingClient {
    int DIMENSIONS = 768;

    enum Task { DOCUMENT, QUERY }

    /** 색인할 글과 그 제목. 제목은 모델이 지원할 때만 따로 보낸다(Gemini: RETRIEVAL_DOCUMENT일 때 title). */
    record Document(String title, String text) {}

    /** L2 정규화된 768차원 벡터. */
    List<float[]> embed(List<String> texts, Task task);

    /** 문서 색인용. 기본은 제목 없이 글만(제목을 따로 받는 모델만 다시 정의한다). */
    default List<float[]> embedDocuments(List<Document> docs) {
        return embed(docs.stream().map(Document::text).toList(), Task.DOCUMENT);
    }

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
