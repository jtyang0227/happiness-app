package kr.happiness.discovery.ai;

import kr.happiness.discovery.config.DiscoveryProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.json.JsonMapper;

@Configuration
public class AiConfig {
    private static final Logger log = LoggerFactory.getLogger(AiConfig.class);

    /** AI_DISABLED=1 이거나 키가 없으면 외부 호출 없이 동작(해피니스 규칙: 즉시 끄기 스위치). */
    static boolean externalAiEnabled(DiscoveryProperties props) {
        return !props.ai().disabled() && props.ai().apiKey() != null && !props.ai().apiKey().isBlank();
    }

    @Bean
    EmbeddingClient embeddingClient(DiscoveryProperties props, JsonMapper json) {
        if (!externalAiEnabled(props)) {
            log.info("AI embedding: local-hash (external AI off)");
            return new HashingEmbeddingClient();
        }
        log.info("AI embedding: gemini {}", props.ai().embeddingModel());
        return new GeminiEmbeddingClient(new GeminiHttp(props.ai(), json), props.ai().embeddingModel());
    }

    @Bean
    ChatClient chatClient(DiscoveryProperties props, JsonMapper json) {
        if (!externalAiEnabled(props)) {
            return (system, user, schema, max) -> { throw new AiUnavailableException("external AI off"); };
        }
        return new GeminiChatClient(new GeminiHttp(props.ai(), json), props.ai().chatModel(), json);
    }
}
