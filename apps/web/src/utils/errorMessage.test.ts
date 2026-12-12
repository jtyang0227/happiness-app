import { describe, it, expect } from 'vitest';
import { apiErrorMessage } from './errorMessage';

const fb = '저장하지 못했어요.';

describe('apiErrorMessage', () => {
  it('4xx 서버 사유를 그대로', () => {
    expect(apiErrorMessage({ response: { status: 409, data: { message: '이미 예약된 시간이에요.' } } }, fb)).toBe('이미 예약된 시간이에요.');
  });
  it('5xx는 서버 문구 대신 화면 문구', () => {
    expect(apiErrorMessage({ response: { status: 500, data: { message: '서버 내부 오류가 발생했습니다.' } } }, fb)).toBe(fb);
  });
  it('사유 없는 4xx는 화면 문구', () => {
    expect(apiErrorMessage({ response: { status: 400, data: {} } }, fb)).toBe(fb);
  });
  it('429는 잠시 후 안내', () => {
    expect(apiErrorMessage({ response: { status: 429, data: {} } }, fb)).toContain('잠시 후');
  });
  it('연결 실패·시간 초과', () => {
    expect(apiErrorMessage({ request: {}, code: 'ERR_NETWORK' }, fb)).toContain('연결하지 못했어요');
    expect(apiErrorMessage({ request: {}, code: 'ECONNABORTED' }, fb)).toContain('응답이 늦어요');
  });
  it('axios가 아닌 오류는 화면 문구', () => {
    expect(apiErrorMessage(new Error('x'), fb)).toBe(fb);
    expect(apiErrorMessage(undefined, fb)).toBe(fb);
  });
});
