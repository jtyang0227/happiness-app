package com.happiness.app.photo.pipeline;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.happiness.app.common.util.ImageProcessingUtil;
import com.happiness.app.photo.entity.Photo;
import com.happiness.app.photo.repository.PhotoRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.Optional;

/**
 * photo-uploaded 이벤트를 받아 풀사이즈·썸네일 생성, 색 분석 결과를 Photo에 반영한다.
 * 같은 메시지가 두 번 와도 안전하다(이미 처리된 사진·삭제된 사진은 건너뜀).
 */
@Slf4j
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(name = "app.kafka.enabled", havingValue = "true")
public class PhotoProcessingConsumer {

    private final ImageProcessingUtil imageProcessingUtil;
    private final PhotoRepository photoRepository;
    private final ObjectMapper objectMapper;

    @KafkaListener(topics = KafkaPipelineConfig.TOPIC, groupId = "photo-processor", concurrency = "${app.kafka.consumer-concurrency:2}")
    public void onPhotoUploaded(String payload) throws Exception {
        PhotoUploadedEvent event = objectMapper.readValue(payload, PhotoUploadedEvent.class);
        handle(event);
    }

    void handle(PhotoUploadedEvent event) throws Exception {
        long started = System.currentTimeMillis();
        Optional<Photo> found = photoRepository.findById(event.photoId());
        String originalFile = event.uid() + "_original" + event.ext();
        if (found.isEmpty()) {
            Files.deleteIfExists(Paths.get("uploads", originalFile));   // 그사이 사진이 삭제됨
            log.info("[photo-pipeline] photo {} 없음 — 원본만 정리", event.photoId());
            return;
        }
        Photo photo = found.get();
        if (!photo.getImageUrl().endsWith(originalFile)) {
            log.info("[photo-pipeline] photo {} 이미 처리됨 — 건너뜀", event.photoId());
            return;
        }

        ImageProcessingUtil.ImageUploadResult result =
                imageProcessingUtil.processOriginal(event.uid(), event.ext(), event.imageRatio());

        photo.setImageUrl(result.imageUrl());
        photo.setThumbnailUrl(result.thumbnailUrl());
        photo.setDominantColor(result.dominantColor());
        photo.setColorPalette(result.colorPalette());
        if (!event.keepUserMood()) {
            photo.setColorMood(result.colorMood());
        }
        photoRepository.save(photo);
        log.info("[photo-pipeline] photo {} 처리 완료 {}ms", event.photoId(), System.currentTimeMillis() - started);
    }
}
