import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { DatabaseModule } from './database/database.module';
import { LibraryModule } from './library/library.module';

@Module({
  imports: [DatabaseModule, AuthModule, LibraryModule],
})
export class AppModule {}
