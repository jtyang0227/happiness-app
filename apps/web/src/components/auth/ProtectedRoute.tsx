/**
 * ProtectedRoute.jsx — 인증 요구 라우트 가드
 *
 * 사용법:
 * <ProtectedRoute>
 *   <MyPage />
 * </ProtectedRoute>
 *
 * 관리자 전용:
 * <ProtectedRoute requiredRoles={['ADMIN']}>
 *   <AdminPage />
 * </ProtectedRoute>
 */

import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import useAuthStore from '../../store/authStore';

export default function ProtectedRoute({ children, requiredRoles }: { children?: React.ReactNode; requiredRoles?: any }) {
  const { isAuthenticated, user, isInitialized } = useAuthStore();
  const location = useLocation();

  if (!isInitialized) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: 'var(--app-vh)' }}>
        <span>인증 확인 중...</span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (requiredRoles && requiredRoles.length > 0) {
    const userRole = user?.role || user?.authority;
    if (!requiredRoles.includes(userRole)) {
      return <Navigate to="/unauthorized" replace />;
    }
  }

  return children;
}
