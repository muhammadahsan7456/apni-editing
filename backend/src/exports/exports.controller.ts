import { Body, Controller, Get, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { CsrfGuard } from '../common/guards/csrf.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateExportJobDto } from './dto/exports.dto';
import { ExportsService } from './exports.service';

@ApiTags('exports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('exports')
export class ExportsController {
  constructor(@Inject(ExportsService) private readonly exports: ExportsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.exports.list(user.id);
  }

  @Post()
  @UseGuards(CsrfGuard)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateExportJobDto) {
    return this.exports.create(user.id, dto);
  }

  @Get(':id')
  getOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.exports.getOne(user.id, id);
  }

  @Post(':id/cancel')
  @UseGuards(CsrfGuard)
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.exports.cancel(user.id, id);
  }

  @Post(':id/retry')
  @UseGuards(CsrfGuard)
  retry(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.exports.retry(user.id, id);
  }
}
