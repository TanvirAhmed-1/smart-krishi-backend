import { Body, Controller, Delete, Get, Headers, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ReviewsService } from './reviews.service';

@ApiTags('Farmer Reviews & Feedback (MongoDB)')
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly service: ReviewsService) {}

  @Get()
  @ApiOperation({ summary: 'List farmer reviews from MongoDB for Home slider & Dashboard' })
  @ApiQuery({ name: 'mine', required: false })
  list(@Query('mine') mine?: string, @Headers('authorization') authHeader?: string) {
    return this.service.listReviews(mine === 'true', authHeader);
  }

  @Post()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Submit a farmer review & star rating to MongoDB' })
  create(@Headers('authorization') authHeader: string | undefined, @Body() body: any) {
    return this.service.createReview(authHeader, body);
  }

  @Delete(':id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete own farmer review from MongoDB' })
  remove(@Headers('authorization') authHeader: string | undefined, @Param('id') id: string) {
    return this.service.deleteReview(authHeader, id);
  }
}
