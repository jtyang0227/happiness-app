package com.happiness.app.photo.pipeline;

/**
 * 사진 원본이 저장된 직후 발행되는 이벤트(토픽: photo-uploaded, 키: photoId).
 *
 * @param photoId       저장된 Photo ID
 * @param uid           업로드 파일 식별자(uploads/{uid}_original{ext})
 * @param ext           확장자(.jpg 등)
 * @param imageRatio    풀사이즈 리사이즈 비율(16:9, 4:3, 1:1, 3:4)
 * @param keepUserMood  사용자가 무드를 직접 지정했으면 true(분석 결과로 덮어쓰지 않음)
 */
public record PhotoUploadedEvent(Long photoId, String uid, String ext, String imageRatio, boolean keepUserMood) {
}
