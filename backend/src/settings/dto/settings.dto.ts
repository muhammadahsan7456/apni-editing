import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export class UpdateSettingsDto {
  @ApiPropertyOptional({ enum: ['dark', 'light'] })
  @IsOptional()
  @IsIn(['dark', 'light'])
  theme?: string;

  @ApiPropertyOptional({ enum: ['beginner', 'advanced'] })
  @IsOptional()
  @IsIn(['beginner', 'advanced'])
  editorMode?: string;

  @ApiPropertyOptional({ enum: ['720p', '1080p', '1440p', '4k'] })
  @IsOptional()
  @IsIn(['720p', '1080p', '1440p', '4k'])
  defaultExport?: string;

  @ApiPropertyOptional({ minimum: 24, maximum: 60 })
  @IsOptional()
  @IsInt()
  @Min(24)
  @Max(60)
  defaultFps?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 60 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(60)
  autosaveSec?: number;
}
