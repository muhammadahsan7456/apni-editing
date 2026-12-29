import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CreateExportJobDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  projectId?: string;

  @ApiProperty({ example: 'eid-vlog-1080p.mp4' })
  @IsString()
  @MaxLength(140)
  fileName!: string;

  @ApiProperty({ enum: ['720p', '1080p', '1440p', '4k'] })
  @IsIn(['720p', '1080p', '1440p', '4k'])
  preset!: string;

  @ApiPropertyOptional({ default: 30 })
  @IsOptional()
  @IsInt()
  @Min(12)
  @Max(120)
  fps?: number = 30;

  @ApiPropertyOptional({ default: 1920 })
  @IsOptional()
  @IsInt()
  @Min(128)
  @Max(7680)
  width?: number = 1920;

  @ApiPropertyOptional({ default: 1080 })
  @IsOptional()
  @IsInt()
  @Min(128)
  @Max(4320)
  height?: number = 1080;
}
