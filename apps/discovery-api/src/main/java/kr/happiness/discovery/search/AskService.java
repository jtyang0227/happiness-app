package kr.happiness.discovery.search;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import kr.happiness.discovery.ai.AiGuard;
import kr.happiness.discovery.ai.AiUnavailableException;
import kr.happiness.discovery.ai.ChatClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * RAG: 하이브리드 검색으로 근거를 모으고, 모델은 그 근거 안에서만 추천한다.
 * 모델이 근거에 없는 작가 id를 내면 버린다(환각 차단). 모델을 못 쓰면 규칙 답.
 */
@Service
public class AskService {
    private static final Logger log = LoggerFactory.getLogger(AskService.class);
    static final int CONTEXT_PHOTOGRAPHERS = 5;
    static final int MAX_RECOMMEND = 3;

    static final String SYSTEM = """
            너는 사진작가 포트폴리오·촬영 예약 앱 '해피니스'의 작가 찾기 도우미다.
            사용자의 질문과 '작가 자료'만 보고, 질문에 가장 맞는 작가를 최대 3명 고르고 이유를 2~3문장 한국어로 쓴다.
            작가 자료에 없는 작가·가격·일정은 말하지 않는다. 맞는 작가가 없으면 photographerIds를 비우고 그렇게 말한다.
            출력은 JSON {"answer": 문자열, "photographerIds": 정수 배열} 하나뿐이다.
            """;

    private final SearchService search;
    private final ChatClient chat;
    private final JsonNode schema;

    public AskService(SearchService search, ChatClient chat, JsonMapper json) {
        this.search = search;
        this.chat = chat;
        this.schema = json.readTree("""
                {"type":"OBJECT","properties":{
                  "answer":{"type":"STRING"},
                  "photographerIds":{"type":"ARRAY","items":{"type":"INTEGER"}}},
                 "required":["answer","photographerIds"]}
                """);
    }

    public record AskResult(String answer, String source, List<SearchResult.PhotographerHit> photographers, int droppedIds) {}

    public AskResult ask(String rawQuestion) {
        String question = rawQuestion == null ? "" : rawQuestion.strip();
        if (question.isEmpty()) return new AskResult("무엇을 찾는지 적어 주세요.", "RULE", List.of(), 0);
        if (question.length() > 300) question = question.substring(0, 300);

        List<SearchResult.PhotographerHit> context = search.search(question, null, null, SearchMode.HYBRID, CONTEXT_PHOTOGRAPHERS).photographers();
        if (context.isEmpty()) {
            return new AskResult("조건에 맞는 작가를 찾지 못했어요. 장르나 지역을 바꿔 다시 물어봐 주세요.", "RULE", List.of(), 0);
        }
        long start = System.nanoTime();
        try {
            JsonNode out = chat.generateJson(SYSTEM, buildUserText(question, context), schema, 512);
            AskResult r = normalize(out, context);
            log.info("ask source=AI qLen={} picked={} dropped={} tookMs={}", question.length(), r.photographers().size(),
                    r.droppedIds(), (System.nanoTime() - start) / 1_000_000);
            return r;
        } catch (AiUnavailableException e) {
            log.info("ask source=RULE reason={}", e.getMessage());
            return ruleAnswer(context);
        }
    }

    static String buildUserText(String question, List<SearchResult.PhotographerHit> context) {
        StringBuilder sb = new StringBuilder();
        sb.append(AiGuard.untrusted("질문", AiGuard.redactPii(question))).append("\n\n");
        for (var g : context) {
            String photos = g.photos().stream().map(p -> p.title() + "(" + nz(p.genre()) + "·" + nz(p.mood()) + ")")
                    .collect(Collectors.joining(", "));
            String body = "id=" + g.id() + " / 이름=" + g.displayName() + " / 지역=" + g.region() + " / 전문=" + nz(g.specialties())
                    + " / 기본가=" + g.basePrice() + "원 / 대표 사진=" + photos;
            sb.append(AiGuard.untrusted("작가 자료", AiGuard.redactPii(body))).append('\n');
        }
        return sb.toString();
    }

    /** 모르는 키 버리기, 글자 정리, 근거에 있는 id만 남기기. */
    static AskResult normalize(JsonNode out, List<SearchResult.PhotographerHit> context) {
        Map<Long, SearchResult.PhotographerHit> allowed = context.stream()
                .collect(Collectors.toMap(SearchResult.PhotographerHit::id, Function.identity(), (a, b) -> a, java.util.LinkedHashMap::new));
        String answer = AiGuard.cleanOutput(out.path("answer").asString(""), 600);
        Set<Long> picked = new LinkedHashSet<>();
        int dropped = 0;
        for (JsonNode n : out.path("photographerIds")) {
            long id = n.asLong(-1);
            if (allowed.containsKey(id)) {
                if (picked.size() < MAX_RECOMMEND) picked.add(id);
            } else {
                dropped++;
            }
        }
        if (answer.isBlank()) return ruleAnswer(context);
        List<SearchResult.PhotographerHit> chosen = new ArrayList<>();
        for (Long id : picked) chosen.add(allowed.get(id));
        return new AskResult(answer, "AI", chosen, dropped);
    }

    static AskResult ruleAnswer(List<SearchResult.PhotographerHit> context) {
        List<SearchResult.PhotographerHit> top = context.stream().limit(MAX_RECOMMEND).toList();
        String names = top.stream().map(g -> g.displayName() + "(" + g.region() + ", " + nz(g.specialties()) + ")")
                .collect(Collectors.joining(", "));
        return new AskResult("질문과 가까운 작가예요: " + names + ". 대표 사진을 보고 마음에 드는 분께 예약을 요청해 보세요.", "RULE", top, 0);
    }

    private static String nz(String s) { return s == null ? "" : s; }
}
