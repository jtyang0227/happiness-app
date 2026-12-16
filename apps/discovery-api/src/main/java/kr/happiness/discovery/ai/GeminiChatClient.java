package kr.happiness.discovery.ai;

import java.util.List;
import java.util.Map;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

public class GeminiChatClient implements ChatClient {
    private final GeminiHttp http;
    private final String model;
    private final JsonMapper json;

    public GeminiChatClient(GeminiHttp http, String model, JsonMapper json) {
        this.http = http;
        this.model = model;
        this.json = json;
    }

    @Override
    public JsonNode generateJson(String systemInstruction, String userText, JsonNode responseSchema, int maxOutputTokens) {
        var body = Map.of(
                "systemInstruction", Map.of("parts", List.of(Map.of("text", systemInstruction + AiGuard.SAFETY_RULES))),
                "contents", List.of(Map.of("role", "user", "parts", List.of(Map.of("text", userText)))),
                "generationConfig", Map.of(
                        "responseMimeType", "application/json",
                        "responseSchema", responseSchema,
                        "temperature", 0.2,
                        "maxOutputTokens", maxOutputTokens,
                        // 생각 토큰이 출력 상한을 먹어 답이 비는 일을 막는다(해피 12-11 사례).
                        "thinkingConfig", Map.of("thinkingBudget", 0)));
        JsonNode res = http.post(model, "generateContent", body);
        String text = res.path("candidates").path(0).path("content").path("parts").path(0).path("text").asString("");
        if (text.isBlank()) throw new AiUnavailableException("empty response");
        try {
            return json.readTree(text);
        } catch (Exception e) {
            throw new AiUnavailableException("non-json response");
        }
    }
}
