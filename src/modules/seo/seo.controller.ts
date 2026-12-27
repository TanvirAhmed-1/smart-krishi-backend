import { Body, Controller, Get, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AdminGuard } from '../admin/admin.guard';
import { GenerateSeoDto, SeoService } from './seo.service';

@ApiTags('Dynamic SEO & AI Metadata')
@Controller()
export class SeoController {
  constructor(private readonly seoService: SeoService) {}

  @Get('seo/pages')
  @ApiOperation({ summary: 'List all public page SEO configs for sitemap and Next.js metadata' })
  listPublicPages() {
    return this.seoService.listAllPageSeo();
  }

  @Get('seo/page')
  @ApiOperation({ summary: 'Get SEO metadata config for a specific public route path' })
  @ApiQuery({ name: 'path', example: '/crops' })
  getPublicPage(@Query('path') path = '/') {
    return this.seoService.getPageSeoByPath(path);
  }

  @Get('admin/seo/pages')
  @ApiBearerAuth()
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'List all Page SEO entries for Admin' })
  listAdminPages() {
    return this.seoService.listAllPageSeo();
  }

  @Put('admin/seo/pages')
  @ApiBearerAuth()
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Create or update Page SEO entry in MongoDB' })
  upsertAdminPage(@Body() body: any) {
    return this.seoService.upsertPageSeo(body);
  }

  @Post('admin/seo/generate')
  @ApiBearerAuth()
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Auto-generate SEO title, description, keywords & OG tags using Gemini AI' })
  generateSeo(@Body() body: GenerateSeoDto) {
    return this.seoService.generateSeoWithAi(body);
  }
}
