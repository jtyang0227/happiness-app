package kr.happiness.discovery.search;

import kr.happiness.discovery.common.ApiException;
import kr.happiness.discovery.common.CurrentUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 작가 등록·사진 등록. 작가 본인만 자기 사진을 올린다. */
@Service
public class CatalogService {
    private final PhotographerRepository photographers;
    private final PhotoRepository photos;

    public CatalogService(PhotographerRepository photographers, PhotoRepository photos) {
        this.photographers = photographers;
        this.photos = photos;
    }

    @Transactional
    public Photographer registerSelf(String displayName, String region, String bio, String specialties, int basePrice) {
        long me = CurrentUser.memberId();
        if (photographers.findByExternalMemberId(me).isPresent()) throw ApiException.conflict("이미 작가로 등록돼 있어요.");
        return photographers.save(new Photographer(me, displayName, region, bio, specialties, basePrice));
    }

    @Transactional
    public Photo addPhoto(long photographerId, String title, String description, String genre, String mood, String tags) {
        Photographer owner = photographers.findById(photographerId).orElseThrow(() -> ApiException.notFound("작가"));
        if (!CurrentUser.isAdmin() && (owner.getExternalMemberId() == null || owner.getExternalMemberId() != CurrentUser.memberId())) {
            throw ApiException.forbidden();
        }
        return save(owner, new Photo(photographerId, title, description, genre, mood, tags));
    }

    /** 시드·이관용(권한 검사는 호출한 쪽). */
    @Transactional
    public Photo save(Photographer owner, Photo photo) {
        photo.rebuildSearchText(owner);
        return photos.save(photo);
    }
}
