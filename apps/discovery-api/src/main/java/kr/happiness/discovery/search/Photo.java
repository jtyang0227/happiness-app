package kr.happiness.discovery.search;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.time.Instant;

/** embedding(vector)·search_tsv(생성 칸)는 JPA에 매핑하지 않고 SQL로만 읽고 쓴다. */
@Entity
@Table(name = "photos")
public class Photo {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "photographer_id", nullable = false)
    private Long photographerId;

    @Column(nullable = false, length = 120)
    private String title;

    private String description;

    @Column(length = 30)
    private String genre;

    @Column(length = 30)
    private String mood;

    @Column(length = 300)
    private String tags;

    @Column(name = "search_text", nullable = false)
    private String searchText;

    @Column(name = "embedding_status", nullable = false, length = 10)
    private String embeddingStatus = "PENDING";

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    protected Photo() {}

    public Photo(Long photographerId, String title, String description, String genre, String mood, String tags) {
        this.photographerId = photographerId;
        update(title, description, genre, mood, tags);
    }

    public void update(String title, String description, String genre, String mood, String tags) {
        this.title = title;
        this.description = description;
        this.genre = genre;
        this.mood = mood;
        this.tags = tags;
        this.embeddingStatus = "PENDING";
    }

    /** 색인 글 = 작가 이름 + 사진 정보 + 작가 지역·전문 분야(작가 단위 질문도 사진에서 잡히게). */
    public void rebuildSearchText(Photographer owner) {
        this.searchText = String.join(" ",
                nz(owner.getDisplayName()), nz(title), nz(description), nz(genre), nz(mood), nz(tags).replace(',', ' '),
                nz(owner.getRegion()), nz(owner.getSpecialties()).replace(',', ' ')).replaceAll("\\s+", " ").strip();
    }

    @PreUpdate
    void touch() { updatedAt = Instant.now(); }

    private static String nz(String s) { return s == null ? "" : s; }

    public Long getId() { return id; }
    public Long getPhotographerId() { return photographerId; }
    public String getTitle() { return title; }
    public String getDescription() { return description; }
    public String getGenre() { return genre; }
    public String getMood() { return mood; }
    public String getTags() { return tags; }
    public String getSearchText() { return searchText; }
}
