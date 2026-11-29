import apiClient from '../api/apiClient';

/**
 * 이미지를 백엔드 /api/upload/image 엔드포인트로 업로드한다.
 * @param {File|Blob} file - 업로드할 파일
 * @param {string} folder - Supabase 버킷 내 폴더 (기본: "photos")
 * @param {function} onProgress - 진행률 콜백 (0~100)
 * @returns {Promise<string>} 업로드된 이미지의 public URL
 *
 * 공용 apiClient를 쓴다 — 토큰 첨부·401 재발급·baseURL(`.../api`)을 다른 API와 똑같이 처리한다.
 * (예전 구현은 앱이 저장하지 않는 localStorage 토큰을 읽고 주소에 `/api`를 한 번 더 붙여 항상 실패했다.)
 */
export async function uploadImage(file: File | Blob, folder = 'photos', onProgress?: (percent: number) => void) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('folder', folder);

  const response = await apiClient.post('/upload/image', formData, {
    // 기본 Content-Type(JSON)이면 axios가 FormData를 JSON으로 바꿔 버린다 — multipart로 지정하면
    // 브라우저가 boundary를 붙여 보낸다.
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 120000,   // 최대 20MB 업로드 — 기본 15초로는 느린 회선에서 끊긴다
    onUploadProgress: (event) => {
      if (onProgress && event.total) {
        onProgress(Math.round((event.loaded * 100) / event.total));
      }
    },
  });

  return response.data.url;
}

/** 둘러보기 격자용 작은 사본 긴 변(px) — 격자 칸(약 250~300px)의 2배 화면 대응 */
const THUMB_EDGE = 512;

/**
 * 렌더링한 캔버스나 이미지 Blob에서 작은 JPEG 사본을 만들어 올리고 주소를 돌려준다.
 * 사진 등록(`POST /photos`)의 thumbnailUrl로 보내면 서버가 우리 버킷 주소일 때만 저장한다.
 * 실패해도 null — 썸네일이 없으면 화면이 원본을 쓰므로 등록을 막지 않는다.
 */
export async function uploadThumbnail(source: HTMLCanvasElement | Blob): Promise<string | null> {
  let bitmap: ImageBitmap | null = null;
  try {
    const src: HTMLCanvasElement | ImageBitmap = source instanceof Blob ? (bitmap = await createImageBitmap(source)) : source;
    const scale = Math.min(1, THUMB_EDGE / Math.max(src.width, src.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(src.width * scale));
    canvas.height = Math.max(1, Math.round(src.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    return blob ? await uploadImage(blob, 'photos') : null;
  } catch {
    return null;
  } finally {
    bitmap?.close?.();
  }
}
