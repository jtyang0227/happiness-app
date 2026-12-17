package com.happiness.app.common.util;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ImageProcessingUtilTest {

    private final ImageProcessingUtil util = new ImageProcessingUtil();
    private final java.util.List<String> created = new java.util.ArrayList<>();

    static MockMultipartFile jpeg(int w, int h) throws IOException {
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(new Color(230, 120, 40));
        g.fillRect(0, 0, w, h);
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "jpg", out);
        return new MockMultipartFile("file", "a.jpg", "image/jpeg", out.toByteArray());
    }

    @AfterEach
    void cleanup() throws IOException {
        for (String uid : created) {
            for (String s : new String[]{"_original", "_full", "_thumb"}) {
                Files.deleteIfExists(Paths.get("uploads", uid + s + ".jpg"));
            }
        }
    }

    @Test
    void saveOriginal_then_processOriginal_creates_full_and_thumb_and_removes_original() throws Exception {
        ImageProcessingUtil.StoredOriginal original = util.saveOriginal(jpeg(1600, 1200));
        created.add(original.uid());
        Path originalPath = Paths.get("uploads", original.uid() + "_original.jpg");
        assertThat(originalPath).exists();
        assertThat(original.url()).isEqualTo("/uploads/" + original.uid() + "_original.jpg");

        ImageProcessingUtil.ImageUploadResult result = util.processOriginal(original.uid(), original.ext(), "4:3");

        assertThat(result.imageUrl()).endsWith("_full.jpg");
        assertThat(result.thumbnailUrl()).endsWith("_thumb.jpg");
        assertThat(result.dominantColor()).startsWith("#");
        assertThat(Paths.get("uploads", original.uid() + "_full.jpg")).exists();
        assertThat(Paths.get("uploads", original.uid() + "_thumb.jpg")).exists();
        assertThat(originalPath).doesNotExist();
    }

    @Test
    void uploadAndResizeImage_keeps_sync_behaviour() throws Exception {
        ImageProcessingUtil.ImageUploadResult result = util.uploadAndResizeImage(jpeg(800, 800), "1:1");
        String uid = result.imageUrl().replace("/uploads/", "").replace("_full.jpg", "");
        created.add(uid);
        assertThat(Paths.get("uploads", uid + "_original.jpg")).doesNotExist();
        assertThat(Paths.get("uploads", uid + "_thumb.jpg")).exists();
    }

    @Test
    void processOriginal_without_original_fails_so_consumer_can_retry() {
        assertThatThrownBy(() -> util.processOriginal("no-such-uid", ".jpg", "1:1"))
                .isInstanceOf(IOException.class);
    }
}
