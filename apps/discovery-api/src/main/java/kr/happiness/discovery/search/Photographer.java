package kr.happiness.discovery.search;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "photographers")
public class Photographer {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "external_member_id", unique = true)
    private Long externalMemberId;

    @Column(name = "display_name", nullable = false, length = 60)
    private String displayName;

    @Column(nullable = false, length = 40)
    private String region;

    private String bio;

    @Column(length = 200)
    private String specialties;

    @Column(name = "base_price", nullable = false)
    private int basePrice;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    protected Photographer() {}

    public Photographer(Long externalMemberId, String displayName, String region, String bio, String specialties, int basePrice) {
        this.externalMemberId = externalMemberId;
        this.displayName = displayName;
        this.region = region;
        this.bio = bio;
        this.specialties = specialties;
        this.basePrice = basePrice;
    }

    public Long getId() { return id; }
    public Long getExternalMemberId() { return externalMemberId; }
    public String getDisplayName() { return displayName; }
    public String getRegion() { return region; }
    public String getBio() { return bio; }
    public String getSpecialties() { return specialties; }
    public int getBasePrice() { return basePrice; }
}
