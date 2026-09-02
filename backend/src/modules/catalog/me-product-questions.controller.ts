import {
  Body,
  Controller,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Public } from '../../common/auth/public.decorator';
import { CustomerAuthGuard } from '../../common/auth/customer-auth.guard';
import { CurrentCustomer } from '../../common/auth/current-customer.decorator';
import type { CustomerUser } from '../../common/auth/current-customer.decorator';
import { ProductQuestionsService } from './product-questions.service';

class QuestionAttachmentDto {
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsString()
  @MaxLength(80)
  contentType!: string;

  @IsString()
  @MaxLength(1_800_000)
  dataUrl!: string;
}

class CreateProductQuestionDto {
  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  body!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => QuestionAttachmentDto)
  attachments?: QuestionAttachmentDto[];
}

@Controller('me/products')
export class MeProductQuestionsController {
  constructor(private readonly questions: ProductQuestionsService) {}

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Post(':productId/questions')
  create(
    @CurrentCustomer() customer: CustomerUser,
    @Param('productId') productId: string,
    @Body() body: CreateProductQuestionDto,
  ) {
    return this.questions.createFromCustomer(customer.userId, productId, body);
  }
}
