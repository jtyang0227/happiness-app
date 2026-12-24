import type { NextConfig } from 'next';

/** 서버가 필요 없는 전시라 파일로만 내보낸다(out/). 어디에 올려도 그대로 열린다. */
const config: NextConfig = { output: 'export', trailingSlash: true, images: { unoptimized: true } };

export default config;
