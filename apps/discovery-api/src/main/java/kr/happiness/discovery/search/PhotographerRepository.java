package kr.happiness.discovery.search;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PhotographerRepository extends JpaRepository<Photographer, Long> {
    Optional<Photographer> findByExternalMemberId(Long externalMemberId);
}
