import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { S3Storage } from './s3.js';
import { FILE_STORAGE } from './storage.types.js';

@Global()
@Module({
  providers: [{ provide: FILE_STORAGE, useFactory: (config: AppConfig) => config.storage && new S3Storage(config.storage), inject: [APP_CONFIG] }],
  exports: [FILE_STORAGE],
})
export class StorageModule {}
