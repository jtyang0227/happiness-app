import { Controller, HttpCode, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { uploadLimits } from '../common/upload-limits.js';
import type { Response } from 'express';
import { StorageService, UploadedFileLike } from './storage.service.js';

/** Spring StorageController — 래퍼 없는 {url, status}. folder는 영문·숫자·`_`·`-` 1~40자만(아니면 400 {error}) — 저장소 경로에 그대로 들어간다 */
@Controller('api/upload')
export class StorageController {
  constructor(private readonly storage: StorageService) {}

  @Post('image')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: uploadLimits(20 * 1024 * 1024) }))
  async upload(@UploadedFile() file: UploadedFileLike | undefined, @Query('folder') folder: string | undefined, @Res({ passthrough: true }) res: Response) {
    if (!file) throw new Error("Required part 'file' is not present."); // Spring: 500
    const f = folder ?? 'photos';
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(f)) {
      res.status(400);
      return { error: '유효하지 않은 folder 값입니다.' };
    }
    return { url: await this.storage.uploadImage(file, f), status: 'success' };
  }
}
