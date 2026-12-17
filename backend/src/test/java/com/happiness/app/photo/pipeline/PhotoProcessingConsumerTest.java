package com.happiness.app.photo.pipeline;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.happiness.app.common.util.ImageProcessingUtil;
import com.happiness.app.photo.entity.Photo;
import com.happiness.app.photo.repository.PhotoRepository;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;

/** Mockito가 Java 25 클래스를 아직 못 다뤄서 손으로 만든 가짜 객체로 검증한다. */
class PhotoProcessingConsumerTest {

    /** processOriginal 호출을 기록하고 정해진 결과를 돌려주는 가짜 */
    static class FakeImageUtil extends ImageProcessingUtil {
        int calls = 0;
        String mood = "WARM";

        @Override
        public ImageUploadResult processOriginal(String uid, String ext, String ratio) {
            calls++;
            return new ImageUploadResult("/uploads/" + uid + "_full" + ext, "/uploads/" + uid + "_thumb" + ext,
                    "#E67828", mood, "[\"#E67828\"]");
        }
    }

    /** findById / save 만 쓰는 가짜 저장소 */
    static PhotoRepository repo(Photo photo, List<Photo> saved) {
        return (PhotoRepository) Proxy.newProxyInstance(PhotoRepository.class.getClassLoader(),
                new Class<?>[]{PhotoRepository.class}, (p, m, args) -> switch (m.getName()) {
                    case "findById" -> Optional.ofNullable(photo);
                    case "save" -> { saved.add((Photo) args[0]); yield args[0]; }
                    case "toString" -> "FakePhotoRepository";
                    default -> throw new UnsupportedOperationException(m.getName());
                });
    }

    private Photo pending(String mood) {
        return Photo.builder().id(7L).memberId(1L).title("t")
                .imageUrl("/uploads/u1_original.jpg").thumbnailUrl("/uploads/u1_original.jpg")
                .imageRatio("1:1").gridColSpan(6).colorMood(mood)
                .likesCount(0).savesCount(0).sharesCount(0).build();
    }

    @Test
    void processes_pending_photo_and_fills_urls_and_colors() throws Exception {
        Photo photo = pending(null);
        List<Photo> saved = new ArrayList<>();
        FakeImageUtil util = new FakeImageUtil();
        PhotoProcessingConsumer consumer = new PhotoProcessingConsumer(util, repo(photo, saved), new ObjectMapper());

        consumer.onPhotoUploaded("{\"photoId\":7,\"uid\":\"u1\",\"ext\":\".jpg\",\"imageRatio\":\"1:1\",\"keepUserMood\":false}");

        assertThat(util.calls).isEqualTo(1);
        assertThat(photo.getImageUrl()).isEqualTo("/uploads/u1_full.jpg");
        assertThat(photo.getThumbnailUrl()).isEqualTo("/uploads/u1_thumb.jpg");
        assertThat(photo.getDominantColor()).isEqualTo("#E67828");
        assertThat(photo.getColorMood()).isEqualTo("WARM");
        assertThat(saved).containsExactly(photo);
    }

    @Test
    void keeps_mood_chosen_by_user() throws Exception {
        Photo photo = pending("COOL");
        PhotoProcessingConsumer consumer = new PhotoProcessingConsumer(new FakeImageUtil(), repo(photo, new ArrayList<>()), new ObjectMapper());

        consumer.handle(new PhotoUploadedEvent(7L, "u1", ".jpg", "1:1", true));

        assertThat(photo.getColorMood()).isEqualTo("COOL");
        assertThat(photo.getImageUrl()).isEqualTo("/uploads/u1_full.jpg");
    }

    @Test
    void duplicate_message_for_processed_photo_is_ignored() throws Exception {
        Photo photo = pending(null);
        photo.setImageUrl("/uploads/u1_full.jpg");
        List<Photo> saved = new ArrayList<>();
        FakeImageUtil util = new FakeImageUtil();
        PhotoProcessingConsumer consumer = new PhotoProcessingConsumer(util, repo(photo, saved), new ObjectMapper());

        consumer.handle(new PhotoUploadedEvent(7L, "u1", ".jpg", "1:1", false));

        assertThat(util.calls).isZero();
        assertThat(saved).isEmpty();
    }

    @Test
    void deleted_photo_is_skipped() throws Exception {
        List<Photo> saved = new ArrayList<>();
        FakeImageUtil util = new FakeImageUtil();
        PhotoProcessingConsumer consumer = new PhotoProcessingConsumer(util, repo(null, saved), new ObjectMapper());

        consumer.handle(new PhotoUploadedEvent(7L, "u1", ".jpg", "1:1", false));

        assertThat(util.calls).isZero();
        assertThat(saved).isEmpty();
    }
}
