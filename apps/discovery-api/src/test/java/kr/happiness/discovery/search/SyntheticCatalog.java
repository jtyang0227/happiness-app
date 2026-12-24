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

    private static final String[] SURNAMES = {"김", "이", "박", "최", "정", "강", "조", "윤", "장", "임"};
    private static final String[] GIVEN = {"서연", "도윤", "하은", "민재", "지우", "현서"};

    public SyntheticCatalog(long seed) {
        this(seed, false);
    }

    /** koreanNames면 "작가 A01" 대신 흔한 성+이름 조합 60개(모두 지어낸 이름)를 쓴다. 이름 말고는 같은 카탈로그다. */
    public SyntheticCatalog(long seed, boolean koreanNames) {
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
            String name = koreanNames ? SURNAMES[i % 10] + GIVEN[i / 10] : String.format("작가 %c%02d", (char) ('A' + i / 10), i % 10);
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

    /** 카탈로그 글에는 한 번도 안 나오는 표현. 같은 낱말이 겹쳐서 맞는 효과를 빼고 뜻만으로 찾는지 본다. */
    static final Map<String, List<String>> UNSEEN_FORMS = Map.ofEntries(
            Map.entry("wedding", List.of("예식 날 본식 스냅", "혼례 기록")),
            Map.entry("profile", List.of("이력서에 넣을 얼굴 컷", "배우 오디션용 상반신 컷")),
            Map.entry("family", List.of("부모님 환갑 기념으로 다 같이", "돌 지난 아기랑 엄마 아빠")),
            Map.entry("pet", List.of("우리 댕댕이", "고양이 집사 기념 컷")),
            Map.entry("couple", List.of("남자친구랑 백일 기념", "썸남썸녀 둘이서")),
            Map.entry("product", List.of("스마트스토어 상세페이지에 올릴 컷", "판매할 물건 이미지")),
            Map.entry("graduation", List.of("대학 마지막 날 캠퍼스 기념", "학위 수여식 날")),
            Map.entry("body", List.of("다이어트 성공 기념 근육 컷", "PT 끝나고 복근 남기기")),
            Map.entry("warm", List.of("아늑하고 온기 도는", "노란빛 감도는")),
            Map.entry("film", List.of("옛날 카메라로 찍은 듯한", "레트로한 입자감")),
            Map.entry("cinematic", List.of("드라마 한 컷 같은", "극장 스크린에 걸릴 듯한")),
            Map.entry("clean", List.of("산뜻하고 환한", "군더더기 없이 새하얀")),
            Map.entry("dreamy", List.of("동화 속처럼 아련한", "뿌옇고 신비로운")),
            Map.entry("moody", List.of("가라앉은 묵직한", "그늘지고 조용한")),
            Map.entry("beach", List.of("파도치는 모래사장", "수평선 보이는 곳")),
            Map.entry("forest", List.of("수목원", "피톤치드 나오는 오솔길")),
            Map.entry("studio", List.of("호리존 있는 촬영 공간", "비 와도 괜찮은 안쪽 공간")),
            Map.entry("city", List.of("빌딩 사이 길거리", "네온사인 켜진 번화가")),
            Map.entry("hanok", List.of("기와집", "경복궁 같은 옛 건물")),
            Map.entry("sunset", List.of("골든아워 하늘", "해 떨어지는 시간 언덕 위")));

    /** avoid와 겹치지 않는 질문을 더 만든다(정답 매기는 규칙은 같다). unseen이면 카탈로그에 없는 표현만 쓴다. */
    public List<Query> moreQueries(int n, long seed, boolean unseen, List<Query> avoid) {
        Random qr = new Random(seed);
        List<Query> out = new ArrayList<>();
        while (out.size() < n) {
            PhotoSpec ps = photographers.get(qr.nextInt(photographers.size())).photos().get(qr.nextInt(4));
            String[] forms = java.util.stream.Stream.of(byKey(PLACES, ps.place()), byKey(MOODS, ps.mood()), byKey(GENRES, ps.genre()))
                    .map(c -> unseen ? new Concept(c.key(), UNSEEN_FORMS.get(c.key())) : c).map(c -> pick(qr, c)).toArray(String[]::new);
            String text = String.format(QUERY_TEMPLATES.get(qr.nextInt(QUERY_TEMPLATES.size())), (Object[]) forms);
            if (java.util.stream.Stream.concat(avoid.stream(), out.stream()).anyMatch(q -> q.text().equals(text))) continue;
            out.add(new Query(text, ps.genre(), ps.mood(), ps.place(), grades(ps.genre(), ps.mood(), ps.place())));
        }
        return out;
    }

    /** exactQueries에 안 나온 나머지 작가 40명의 이름 질문. */
    public List<Query> moreExactQueries() {
        List<String> used = exactQueries.stream().map(q -> q.grades().keySet().iterator().next()).toList();
        return photographers.stream().filter(p -> !used.contains(p.name()))
                .map(p -> new Query(p.name() + " " + p.specialties().split(", ")[0], null, null, null, Map.of(p.name(), 2))).toList();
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
