import { Body, Controller, Get, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { AiChatDto, AiService } from './ai.service';

@ApiTags('Bangla AI Assistant & Vision Disease Triage')
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('chat')
  @ApiOperation({ summary: 'Ask Bangla agriculture assistant grounded with live Open-Meteo, SoilGrids & BARC/BRRI/BARI data' })
  chat(@Body() body: AiChatDto) {
    return this.aiService.ask(body);
  }

  @Get('conversations')
  @ApiOperation({ summary: 'List saved AI conversations from MongoDB' })
  conversations() {
    return this.aiService.getConversations();
  }

  @Post('disease-analysis')
  @ApiOperation({ summary: 'Upload crop photo to Cloudinary and run Gemini Vision / Verified Disease Triage' })
  @ApiConsumes('multipart/form-data')
  @ApiQuery({ name: 'cropSlug', required: false })
  @ApiQuery({ name: 'upazilaId', required: false })
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  analyzeDisease(
    @UploadedFile() file: Express.Multer.File,
    @Query('cropSlug') cropSlug?: string,
    @Query('upazilaId') upazilaId?: string,
  ) {
    return this.aiService.analyzeDiseaseImage(file, cropSlug, upazilaId);
  }
}
