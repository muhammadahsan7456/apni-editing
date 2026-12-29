import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateProfileDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  displayName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  bio?: string;

  @ApiPropertyOptional({ example: 'en-PK' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  locale?: string;
}

export class DeleteAccountDto {
  @ApiProperty({ description: 'Current password confirmation' })
  @IsString()
  @MinLength(1)
  password!: string;
}
