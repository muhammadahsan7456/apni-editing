import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class RequestUploadUrlDto {
  @ApiProperty({ example: 'clip.mp4' })
  @IsString()
  @MaxLength(180)
  fileName!: string;

  @ApiProperty({ example: 'video/mp4' })
  @IsString()
  @MaxLength(100)
  mimeType!: string;

  @ApiProperty({ enum: ['VIDEO', 'AUDIO', 'IMAGE', 'FONT', 'OTHER'] })
  @IsIn(['VIDEO', 'AUDIO', 'IMAGE', 'FONT', 'OTHER'])
  kind!: 'VIDEO' | 'AUDIO' | 'IMAGE' | 'FONT' | 'OTHER';

  @ApiProperty({ example: 1048576 })
  @IsInt()
  @Min(1)
  @Max(2 * 1024 * 1024 * 1024) // 2 GB max per asset
  sizeBytes!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  projectId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  durationSec?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  width?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  height?: number;
}
