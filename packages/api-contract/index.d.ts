/**
 * @happiness/api-contract — 서버(apps/api-rs)와 클라이언트(apps/web·mobile)가 같이 쓰는 API 타입.
 * 타입만 있다(.d.ts). 반드시 `import type`으로 가져온다 — 런타임 코드가 없어서 번들러 설정이 필요 없다.
 * 계획: DESIGN_PROMPTS/planning/PLANNING_api-type-sharing.md
 */
export * from './envelope';
export * from './member';
export * from './photo';
export * from './series';
export * from './gathering';
export * from './portfolio';
export * from './delivery';
export * from './analytics';
export * from './booking';
export * from './meet';
export * from './moodboard';
export * from './gallery';
export * from './admin';
export * from './events';
export * from './social';
export * from './ticket';
export * from './colorhunt';
export * from './aisuggest';
export * from './helper';
export * from './photocredits';
export * from './agent';
export * from './flags';
export * from './showcase';
export * from './outing';
export * from './snapday';
export * from './routes';
