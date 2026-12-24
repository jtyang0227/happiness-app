package kr.happiness.discovery.ai;

import tools.jackson.databind.JsonNode;

public interface ChatClient {
    /** 시스템 지침 + 사용자 글을 보내고 JSON 스키마에 맞는 응답을 받는다. 못 쓰면 AiUnavailableException. */
    JsonNode generateJson(String systemInstruction, String userText, JsonNode responseSchema, int maxOutputTokens);
}
