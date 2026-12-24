package kr.happiness.discovery.search;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Clock;
import kr.happiness.discovery.common.ApiException;
import kr.happiness.discovery.common.ClientIp;
import kr.happiness.discovery.common.RateLimiter;
import kr.happiness.discovery.config.DiscoveryProperties;
import org.springframework.http.HttpStatus;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/search")
@Validated
public class SearchController {
    private final SearchService search;
    private final AskService ask;
    private final RateLimiter searchLimiter;
    private final RateLimiter askLimiter;
    private final String trustedIpHeader;

    public SearchController(SearchService search, AskService ask, DiscoveryProperties props, Clock clock) {
        this.search = search;
        this.ask = ask;
        this.searchLimiter = new RateLimiter(props.search().searchPerMinute(), 60_000, clock);
        this.askLimiter = new RateLimiter(props.search().askPerMinute(), 60_000, clock);
        this.trustedIpHeader = props.trustedIpHeader();
    }

    @GetMapping
    public SearchResult search(@RequestParam String q,
                               @RequestParam(required = false) String region,
                               @RequestParam(required = false) String genre,
                               @RequestParam(defaultValue = "hybrid") String mode,
                               @RequestParam(defaultValue = "10") int size,
                               HttpServletRequest req) {
        limit(searchLimiter, req);
        return search.search(q, region, genre, SearchMode.parse(mode), size);
    }

    public record AskRequest(@NotBlank @Size(max = 300) String question) {}

    @PostMapping("/ask")
    public AskService.AskResult ask(@RequestBody @Validated AskRequest body, HttpServletRequest req) {
        limit(askLimiter, req);
        return ask.ask(body.question());
    }

    private void limit(RateLimiter limiter, HttpServletRequest req) {
        if (!limiter.tryAcquire(ClientIp.of(req, trustedIpHeader))) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "요청이 너무 많아요. 잠시 뒤 다시 시도해 주세요.");
        }
    }
}
