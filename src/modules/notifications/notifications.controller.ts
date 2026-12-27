import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications & Agri Alerts')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Get active weather alerts, task reminders, and saved notifications' })
  @ApiQuery({ name: 'upazilaId', required: false })
  list(@Query('upazilaId') upazilaId?: string) {
    return this.notificationsService.listNotifications(upazilaId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a custom farm alert or reminder in MongoDB' })
  create(@Body() body: any) {
    return this.notificationsService.createNotification(body);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark a notification as read' })
  markRead(@Param('id') id: string) {
    return this.notificationsService.markRead(id);
  }
}
