package kr.happiness.discovery.ai;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import kr.happiness.discovery.config.DiscoveryProperties;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Gemini REST 호출. 키는 쿼리 문자열이 아니라 x-goog-api-key 헤더(접근 로그에 남지 않게). */
public class GeminiHttp {
    private final HttpClient http;
    private final DiscoveryProperties.Ai props;
    private final JsonMapper json;

    public GeminiHttp(DiscoveryProperties.Ai props, JsonMapper json) {
        this.props = props;
        this.json = json;
        this.http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    }

    public JsonNode post(String model, String method, Object body) {
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create(props.baseUrl() + "/models/" + model + ":" + method))
                    .timeout(Duration.ofSeconds(props.timeoutSeconds()))
                    .header("Content-Type", "application/json")
                    .header("x-goog-api-key", props.apiKey())
                    .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
                    .build();
            HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() / 100 != 2) {
                throw new AiUnavailableException("Gemini " + method + " HTTP " + res.statusCode());
            }
            return json.readTree(res.body());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new AiUnavailableException("interrupted");
        } catch (AiUnavailableException e) {
            throw e;
        } catch (Exception e) {
            throw new AiUnavailableException("Gemini " + method + " " + e.getClass().getSimpleName());
        }
    }
}
