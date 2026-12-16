package kr.happiness.discovery.common;

import java.time.Clock;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 키(IP·회원)별 고정 창 속도 제한. 서버 한 대 기준 인메모리 — 여러 대로 늘리면 Redis로 옮긴다.
 */
public class RateLimiter {
    private record Window(long startMillis, int count) {}

    private final int limit;
    private final long windowMillis;
    private final Clock clock;
    private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();

    public RateLimiter(int limit, long windowMillis, Clock clock) {
        this.limit = limit;
        this.windowMillis = windowMillis;
        this.clock = clock;
    }

    /** 허용이면 true. */
    public boolean tryAcquire(String key) {
        long now = clock.millis();
        Window w = windows.compute(key, (k, old) ->
                old == null || now - old.startMillis() >= windowMillis ? new Window(now, 1) : new Window(old.startMillis(), old.count() + 1));
        if (windows.size() > 50_000) {
            windows.entrySet().removeIf(e -> now - e.getValue().startMillis() >= windowMillis);
        }
        return w.count() <= limit;
    }
}
