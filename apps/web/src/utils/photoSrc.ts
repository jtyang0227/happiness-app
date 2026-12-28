/**
 * 목록의 작은 칸에 쓸 사진 주소.
 * 서버의 imageUrl512는 주소에 `_1024.`가 든 옛 사진만 작은 파일이고, 나머지는 원본(imageUrl)과 같다.
 * 그래서 원본과 다를 때만 쓰고, 같으면 썸네일을 쓴다.
 */
export function gridPhotoSrc(p: { imageUrl?: string | null; imageUrl512?: string | null; thumbnailUrl?: string | null }): string {
  if (p.imageUrl512 && p.imageUrl512 !== p.imageUrl) return p.imageUrl512;
  return p.thumbnailUrl || p.imageUrl || '';
}
