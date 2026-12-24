package kr.happiness.discovery.search;

public enum SearchMode {
    KEYWORD, VECTOR, HYBRID;

    public static SearchMode parse(String s) {
        if (s == null || s.isBlank()) return HYBRID;
        try {
            return valueOf(s.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            return HYBRID;
        }
    }
}
