import { Body, Controller, Get, Headers, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UsersService } from './users.service';

@ApiTags('Farmer Profile & Favorites (MongoDB)')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('profile')
  @ApiOperation({ summary: 'Get logged-in farmer profile from MongoDB' })
  getProfile(@Headers('authorization') authHeader?: string) {
    return this.usersService.getProfile(authHeader);
  }

  @Patch('profile')
  @ApiOperation({ summary: 'Update farmer profile in MongoDB' })
  updateProfile(@Headers('authorization') authHeader: string | undefined, @Body() body: any) {
    return this.usersService.updateProfile(authHeader, body);
  }

  @Get('favorites')
  @ApiOperation({ summary: 'List favorite crops for logged-in farmer' })
  getFavorites(@Headers('authorization') authHeader?: string) {
    return this.usersService.getFavorites(authHeader);
  }

  @Post('favorites/:cropSlug')
  @ApiOperation({ summary: 'Toggle a crop in farmer favorites (MongoDB)' })
  toggleFavorite(
    @Headers('authorization') authHeader: string | undefined,
    @Param('cropSlug') cropSlug: string,
  ) {
    return this.usersService.toggleFavoriteCrop(authHeader, cropSlug);
  }
}
