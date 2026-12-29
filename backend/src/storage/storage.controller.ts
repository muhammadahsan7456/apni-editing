import { Body, Controller, Delete, Get, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { CsrfGuard } from '../common/guards/csrf.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RequestUploadUrlDto } from './dto/storage.dto';
import { StorageService } from './storage.service';

@ApiTags('storage')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('storage')
export class StorageController {
  constructor(@Inject(StorageService) private readonly storage: StorageService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.storage.list(user.id);
  }

  @Post('upload-url')
  @UseGuards(CsrfGuard)
  createUploadUrl(@CurrentUser() user: AuthUser, @Body() dto: RequestUploadUrlDto) {
    return this.storage.createUploadUrl(user.id, dto);
  }

  @Post(':assetId/complete')
  @UseGuards(CsrfGuard)
  completeUpload(@CurrentUser() user: AuthUser, @Param('assetId') assetId: string) {
    return this.storage.completeUpload(user.id, assetId);
  }

  @Get(':assetId/download-url')
  getDownloadUrl(@CurrentUser() user: AuthUser, @Param('assetId') assetId: string) {
    return this.storage.getDownloadUrl(user.id, assetId);
  }

  @Delete(':assetId')
  @UseGuards(CsrfGuard)
  remove(@CurrentUser() user: AuthUser, @Param('assetId') assetId: string) {
    return this.storage.remove(user.id, assetId);
  }
}
