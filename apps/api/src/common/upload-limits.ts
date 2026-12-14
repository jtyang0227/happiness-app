/**
 * multipart 상한 — 파일 크기만 막으면 작은 글자 칸을 수만 개 보내 메모리를 채울 수 있다(multer 기본값은 칸 수 무제한·칸 1MB).
 * 넘으면 multer 오류 → Nest가 400(크기는 413 → 필터가 400 F002)으로 바꾼다.
 */
export function uploadLimits(fileSize: number, fieldSize = 64 * 1024) {
  return { fileSize, files: 1, fields: 20, fieldSize, parts: 25 };
}
