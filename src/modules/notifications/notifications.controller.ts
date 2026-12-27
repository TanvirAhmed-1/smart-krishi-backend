import { Body, Controller, Get, Headers, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { verifyOptionalBearer } from '../../common/security.utils';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications & Agri Alerts')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Get personalized weather alerts, favorite crop advisories, task reminders, and saved notifications' })
  @ApiQuery({ name: 'upazilaId', required: false })
  list(@Query('upazilaId') upazilaId?: string, @Headers('authorization') auth?: string) {
    return this.notificationsService.listNotifications(upazilaId, verifyOptionalBearer(auth));
  }

  @Post()
  @ApiOperation({ summary: 'Create a custom farm alert or reminder in MongoDB' })
  create(@Body() body: any, @Headers('authorization') auth?: string) {
    return this.notificationsService.createNotification(body, verifyOptionalBearer(auth));
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark a notification as read' })
  markRead(@Param('id') id: string, @Headers('authorization') auth?: string) {
    return this.notificationsService.markRead(id, verifyOptionalBearer(auth));
  }
}
