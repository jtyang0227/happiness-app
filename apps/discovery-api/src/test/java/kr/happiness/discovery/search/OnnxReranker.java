package kr.happiness.discovery.search;

import ai.djl.huggingface.tokenizers.Encoding;
import ai.djl.huggingface.tokenizers.HuggingFaceTokenizer;
import ai.djl.util.PairList;
import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;
import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

/**
 * 교차 인코더 리랭커(bge-reranker-v2-m3, int8 ONNX). 질문과 글을 한 번에 읽어 관련도 점수를 낸다.
 * 이 컴퓨터의 CPU에서만 돌고 밖으로 아무것도 보내지 않는다.
 */
final class OnnxReranker implements AutoCloseable {
    private final OrtEnvironment env = OrtEnvironment.getEnvironment();
    private final OrtSession session;
    private final HuggingFaceTokenizer tokenizer;

    OnnxReranker(Path dir) throws OrtException, IOException {
        this.session = env.createSession(dir.resolve("model_int8.onnx").toString(), new OrtSession.SessionOptions());
        this.tokenizer = HuggingFaceTokenizer.newInstance(dir.resolve("tokenizer.json"),
                Map.of("padding", "true", "truncation", "true", "maxLength", "256", "modelMaxLength", "256"));
    }

    float[] score(String query, List<String> passages) throws OrtException {
        PairList<String, String> pairs = new PairList<>();
        passages.forEach(p -> pairs.add(query, p));
        Encoding[] enc = tokenizer.batchEncode(pairs);
        long[][] ids = new long[enc.length][];
        long[][] mask = new long[enc.length][];
        for (int i = 0; i < enc.length; i++) {
            ids[i] = enc[i].getIds();
            mask[i] = enc[i].getAttentionMask();
        }
        try (OnnxTensor a = OnnxTensor.createTensor(env, ids); OnnxTensor b = OnnxTensor.createTensor(env, mask);
             OrtSession.Result r = session.run(Map.of("input_ids", a, "attention_mask", b))) {
            float[][] logits = (float[][]) r.get(0).getValue();
            float[] out = new float[logits.length];
            for (int i = 0; i < out.length; i++) out[i] = logits[i][0];
            return out;
        }
    }

    @Override
    public void close() throws OrtException {
        tokenizer.close();
        session.close();
    }
}
