/** 조건부 class 이름을 잇는다 */
export const cx = (...names: (string | false | null | undefined)[]): string => names.filter(Boolean).join(' ');
