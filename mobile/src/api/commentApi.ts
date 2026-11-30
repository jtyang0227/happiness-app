import { apiCall } from './typedApi';

export const commentApi = {
  getComments: (photoId: number | string) => apiCall('GET /photos/{photoId}/comments', { params: { photoId } }),
  /** 작성자는 서버가 로그인 회원으로 정한다 — memberId 인자는 예전 호출부 호환용(보내지 않음) */
  addComment:  (photoId: number | string, _memberId: unknown, content: string, parentId: number | null = null) =>
    apiCall('POST /photos/{photoId}/comments', { params: { photoId }, body: { content, parentId } }),
  deleteComment: (commentId: number | string) => apiCall('DELETE /comments/{id}', { params: { id: commentId } }),
};
