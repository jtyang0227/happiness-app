import { apiCall } from './typedApi';

export const followApi = {
  follow:      (followerId: number, followingId: number) => apiCall('POST /follows', { query: { followerId, followingId } }),
  unfollow:    (followerId: number, followingId: number) => apiCall('DELETE /follows', { query: { followerId, followingId } }),
  isFollowing: (followerId: number, followingId: number) => apiCall('GET /follows/check', { query: { followerId, followingId } }),
  getCount:    (memberId: number) => apiCall('GET /follows/count', { query: { memberId } }),
  getFollowers:(memberId: number) => apiCall('GET /follows/followers', { query: { memberId } }),
  getFollowing:(memberId: number) => apiCall('GET /follows/following', { query: { memberId } }),
};
