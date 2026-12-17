package kr.happiness.discovery.ai;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.zip.CRC32;

/**
 * 외부 호출 없는 대체 임베딩(키 없음·AI_DISABLED·시험). 글자 2·3-gram과 낱말을 해시해 768칸에 더한다.
 * 뜻(동의어)은 모르지만 결정적이고 빠르다 — 평가 문서에 '해시 임베딩' 결과를 따로 적는다.
 */
public class HashingEmbeddingClient implements EmbeddingClient {

    @Override
    public List<float[]> embed(List<String> texts, Task task) {
        return texts.stream().map(this::vector).toList();
    }

    private float[] vector(String text) {
        float[] v = new float[DIMENSIONS];
        String t = text == null ? "" : text.toLowerCase().replaceAll("\\s+", " ").strip();
        for (String word : t.split(" ")) {
            if (word.isEmpty()) continue;
            add(v, "w:" + word, 1.0f);
            String padded = "^" + word + "$";
            for (int n = 2; n <= 3; n++) {
                for (int i = 0; i + n <= padded.length(); i++) {
                    add(v, "g:" + padded.substring(i, i + n), 0.5f);
                }
            }
        }
        return EmbeddingClient.normalize(v);
    }

    private static void add(float[] v, String feature, float weight) {
        CRC32 crc = new CRC32();
        crc.update(feature.getBytes(StandardCharsets.UTF_8));
        long h = crc.getValue();
        int idx = (int) (h % DIMENSIONS);
        v[idx] += ((h >>> 31) & 1) == 0 ? weight : -weight;
    }

    @Override
    public String modelName() {
        return "local-hash-v1";
    }
}
