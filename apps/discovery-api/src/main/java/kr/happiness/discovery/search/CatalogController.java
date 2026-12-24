package kr.happiness.discovery.search;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/photographers")
public class CatalogController {
    private final CatalogService catalog;

    public CatalogController(CatalogService catalog) {
        this.catalog = catalog;
    }

    public record PhotographerRequest(@NotBlank @Size(max = 60) String displayName, @NotBlank @Size(max = 40) String region,
                                      @Size(max = 2000) String bio, @Size(max = 200) String specialties,
                                      @Min(0) @Max(100_000_000) int basePrice) {}

    public record PhotoRequest(@NotBlank @Size(max = 120) String title, @Size(max = 2000) String description,
                               @Size(max = 30) String genre, @Size(max = 30) String mood, @Size(max = 300) String tags) {}

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> register(@RequestBody @Validated PhotographerRequest r) {
        Photographer p = catalog.registerSelf(strip(r.displayName()), strip(r.region()), strip(r.bio()), strip(r.specialties()), r.basePrice());
        return Map.of("id", p.getId());
    }

    @PostMapping("/{id}/photos")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> addPhoto(@PathVariable long id, @RequestBody @Validated PhotoRequest r) {
        Photo p = catalog.addPhoto(id, strip(r.title()), strip(r.description()), strip(r.genre()), strip(r.mood()), strip(r.tags()));
        return Map.of("id", p.getId(), "embeddingStatus", "PENDING");
    }

    /** 태그 제거(검색 결과는 글자로만 그려지지만, 저장 단계에서 한 번 더). */
    private static String strip(String s) {
        return s == null ? null : s.replaceAll("<[^>]*>", "").strip();
    }
}
