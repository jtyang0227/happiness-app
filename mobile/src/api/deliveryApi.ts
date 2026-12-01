import { apiCall } from './typedApi';

export const deliveryApi = {
  getMyList: () => apiCall('GET /delivery'),
};
