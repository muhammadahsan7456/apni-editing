import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { CsrfGuard } from '../common/guards/csrf.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateProjectDto, CreateVersionDto, ListProjectsQueryDto, UpdateProjectDto } from './dto/projects.dto';
import { ProjectsService } from './projects.service';

@ApiTags('projects')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('projects')
export class ProjectsController {
  constructor(@Inject(ProjectsService) private readonly projects: ProjectsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListProjectsQueryDto) {
    return this.projects.list(user.id, query);
  }

  @Post()
  @UseGuards(CsrfGuard)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateProjectDto) {
    return this.projects.create(user.id, dto);
  }

  @Get(':id')
  getOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.projects.getOne(user.id, id);
  }

  @Patch(':id')
  @UseGuards(CsrfGuard)
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateProjectDto) {
    return this.projects.update(user.id, id, dto);
  }

  @Delete(':id')
  @UseGuards(CsrfGuard)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.projects.remove(user.id, id);
  }

  @Get(':id/versions')
  listVersions(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.projects.listVersions(user.id, id);
  }

  @Post(':id/versions')
  @UseGuards(CsrfGuard)
  createVersion(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CreateVersionDto) {
    return this.projects.createVersion(user.id, id, dto);
  }

  @Post(':id/versions/:versionId/restore')
  @UseGuards(CsrfGuard)
  restoreVersion(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('versionId') versionId: string) {
    return this.projects.restoreVersion(user.id, id, versionId);
  }
}
