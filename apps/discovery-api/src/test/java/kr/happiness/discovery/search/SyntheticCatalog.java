package kr.happiness.discovery.search;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

/**
 * 평가용 합성 카탈로그(작가 60·사진 300·질문 40). 실명·연락처 없음, 시드 고정.
 * 각 개념(장르·분위기·장소)마다 같은 뜻의 표현이 3개씩 있고, 문서와 질문은 서로 독립적으로 표현을 고른다 →
 * 같은 뜻을 다른 말로 묻는 경우(동의어·바꿔 말하기)가 생긴다. 키워드 검색이 약한 지점을 재려는 설계다.
 */
public final class SyntheticCatalog {

    public record Concept(String key, List<String> forms) {}

    public record PhotoSpec(String genre, String mood, String place, String title, String description, String tags) {}

    public record PhotographerSpec(String name, String region, String specialties, int basePrice, List<PhotoSpec> photos) {}

    /** grades: 작가 이름 → 관련도(2 = 장르·분위기·장소 모두 맞는 사진, 1 = 장르 + 하나). */
    public record Query(String text, String genre, String mood, String place, Map<String, Integer> grades) {}

    public static final List<Concept> GENRES = List.of(
            new Concept("wedding", List.of("웨딩 스냅", "결혼식 촬영", "신랑 신부 사진")),
            new Concept("profile", List.of("프로필 촬영", "인물 사진", "개인 프로필")),
            new Concept("family", List.of("가족사진", "온 가족 기념 촬영", "아이와 부모 사진")),
            new Concept("pet", List.of("반려동물 촬영", "강아지 사진", "반려견 스냅")),
            new Concept("couple", List.of("커플 스냅", "연인 사진", "데이트 스냅")),
            new Concept("product", List.of("제품 촬영", "상품 사진", "쇼핑몰 제품컷")),
            new Concept("graduation", List.of("졸업 사진", "학사모 스냅", "졸업식 기념 촬영")),
            new Concept("body", List.of("바디프로필", "운동 몸 사진", "헬스 바디 촬영")));

    public static final List<Concept> MOODS = List.of(
            new Concept("warm", List.of("따뜻한 색감", "포근한 분위기", "햇살 가득한 톤")),
            new Concept("film", List.of("필름 감성", "아날로그 필름 톤", "빈티지 필름 느낌")),
            new Concept("cinematic", List.of("시네마틱", "영화 같은 장면", "영화 스틸컷 느낌")),
            new Concept("clean", List.of("깔끔하고 밝은", "화사하고 깨끗한", "밝은 화이트 톤")),
            new Concept("dreamy", List.of("몽환적인", "꿈결 같은", "은은하게 번지는")),
            new Concept("moody", List.of("어둡고 차분한", "무드 있는 저채도", "차분한 저조도")));

    public static final List<Concept> PLACES = List.of(
            new Concept("beach", List.of("바닷가", "해변", "바다 앞")),
            new Concept("forest", List.of("숲속", "나무 사이 산책로", "초록 숲")),
            new Concept("studio", List.of("스튜디오", "실내 촬영장", "조명 세트")),
            new Concept("city", List.of("도심 골목", "시내 거리", "도시 야경")),
            new Concept("hanok", List.of("한옥", "전통 가옥", "고궁 돌담길")),
            new Concept("sunset", List.of("노을 지는 언덕", "해 질 녘", "석양 아래")));

    static final List<String> REGIONS = List.of("서울 성수", "서울 송파", "서울 마포", "부산 해운대", "제주", "강릉",
            "경주", "인천 송도", "대구 수성", "전주 한옥마을");

    private static final List<String> QUERY_TEMPLATES = List.of(
            "%s에서 %s %s 찍어줄 작가",
            "%2$s %3$s 잘하는 작가 추천해줘 %1$s 배경으로",
            "%s 배경 %s 느낌의 %s",
            "%3$s 원해요. %2$s 분위기, 장소는 %1$s");

    public final List<PhotographerSpec> photographers = new ArrayList<>();
    public final List<Query> queries = new ArrayList<>();
    /** 정확한 말 질문(작가 이름 + 장르) 20개: 정답은 그 작가 하나. 이름·고유어는 키워드가 강한 영역. */
    public final List<Query> exactQueries = new ArrayList<>();

    public SyntheticCatalog(long seed) {
        Random r = new Random(seed);
        for (int i = 0; i < 60; i++) {
            Concept g = GENRES.get(i % GENRES.size());
            Concept m = MOODS.get(r.nextInt(MOODS.size()));
            Concept p1 = PLACES.get(r.nextInt(PLACES.size()));
            Concept p2 = PLACES.get(r.nextInt(PLACES.size()));
            List<PhotoSpec> photos = new ArrayList<>();
            for (int k = 0; k < 4; k++) {
                photos.add(photo(r, g, m, k % 2 == 0 ? p1 : p2));
            }
            photos.add(photo(r, GENRES.get(r.nextInt(GENRES.size())), MOODS.get(r.nextInt(MOODS.size())), PLACES.get(r.nextInt(PLACES.size()))));
            String name = String.format("작가 %c%02d", (char) ('A' + i / 10), i % 10);
            photographers.add(new PhotographerSpec(name, REGIONS.get(r.nextInt(REGIONS.size())),
                    pick(r, g) + ", " + pick(r, m), 150_000 + r.nextInt(20) * 10_000, photos));
        }
        // 질문: 실제로 존재하는 (장르, 분위기, 장소) 조합에서 뽑는다.
        Random qr = new Random(seed * 31 + 7);
        while (queries.size() < 40) {
            PhotographerSpec target = photographers.get(qr.nextInt(photographers.size()));
            PhotoSpec ps = target.photos().get(qr.nextInt(4));
            Concept g = byKey(GENRES, ps.genre()), m = byKey(MOODS, ps.mood()), p = byKey(PLACES, ps.place());
            String text = String.format(QUERY_TEMPLATES.get(qr.nextInt(QUERY_TEMPLATES.size())), pick(qr, p), pick(qr, m), pick(qr, g));
            if (queries.stream().anyMatch(q -> q.text().equals(text))) continue;
            queries.add(new Query(text, g.key(), m.key(), p.key(), grades(g.key(), m.key(), p.key())));
        }
        for (int i = 0; i < 20; i++) {
            PhotographerSpec target = photographers.get((i * 7 + 3) % photographers.size());
            String genreForm = target.specialties().split(", ")[0];
            exactQueries.add(new Query(target.name() + " " + genreForm, null, null, null, Map.of(target.name(), 2)));
        }
    }

    private Map<String, Integer> grades(String g, String m, String p) {
        Map<String, Integer> out = new LinkedHashMap<>();
        for (PhotographerSpec ps : photographers) {
            int best = 0;
            for (PhotoSpec photo : ps.photos()) {
                if (!photo.genre().equals(g)) continue;
                int hits = (photo.mood().equals(m) ? 1 : 0) + (photo.place().equals(p) ? 1 : 0);
                best = Math.max(best, hits == 2 ? 2 : hits == 1 ? 1 : 0);
            }
            if (best > 0) out.put(ps.name(), best);
        }
        return out;
    }

    private static PhotoSpec photo(Random r, Concept g, Concept m, Concept p) {
        String gf = pick(r, g), mf = pick(r, m), pf = pick(r, p);
        String title = pf + "의 " + gf;
        String description = mf + "으로 담은 " + gf + ". " + pf + "에서 자연스럽게 촬영했어요.";
        return new PhotoSpec(g.key(), m.key(), p.key(), title, description, String.join(",", gf, mf, pf));
    }

    private static String pick(Random r, Concept c) {
        return c.forms().get(r.nextInt(c.forms().size()));
    }

    private static Concept byKey(List<Concept> list, String key) {
        return list.stream().filter(c -> c.key().equals(key)).findFirst().orElseThrow();
    }
}
