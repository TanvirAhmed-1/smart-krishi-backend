import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminGuard } from './admin.guard';
import { AdminService } from './admin.service';

@ApiTags('Admin Full-CRUD Management')
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Get MongoDB collection counts and import logs for Admin dashboard' })
  getOverview() {
    return this.adminService.getOverview();
  }

  // --- Categories CRUD ---
  @Post('categories')
  @ApiOperation({ summary: 'Create a new crop category in MongoDB' })
  createCategory(@Body() body: any) {
    return this.adminService.createCategory(body);
  }

  @Patch('categories/:slug')
  @ApiOperation({ summary: 'Update a crop category in MongoDB' })
  updateCategory(@Param('slug') slug: string, @Body() body: any) {
    return this.adminService.updateCategory(slug, body);
  }

  @Delete('categories/:slug')
  @ApiOperation({ summary: 'Delete a crop category from MongoDB' })
  deleteCategory(@Param('slug') slug: string) {
    return this.adminService.deleteCategory(slug);
  }

  // --- Crops CRUD ---
  @Post('crops')
  @ApiOperation({ summary: 'Create a new crop in MongoDB' })
  createCrop(@Body() body: any) {
    return this.adminService.createCrop(body);
  }

  @Patch('crops/:slug')
  @ApiOperation({ summary: 'Update a crop in MongoDB' })
  updateCrop(@Param('slug') slug: string, @Body() body: any) {
    return this.adminService.updateCrop(slug, body);
  }

  @Delete('crops/:slug')
  @ApiOperation({ summary: 'Delete a crop and its varieties from MongoDB' })
  deleteCrop(@Param('slug') slug: string) {
    return this.adminService.deleteCrop(slug);
  }

  // --- Varieties CRUD ---
  @Post('varieties')
  @ApiOperation({ summary: 'Create a new crop variety with yield & disease resistance in MongoDB' })
  createVariety(@Body() body: any) {
    return this.adminService.createVariety(body);
  }

  @Patch('varieties/:id')
  @ApiOperation({ summary: 'Update a crop variety in MongoDB' })
  updateVariety(@Param('id') id: string, @Body() body: any) {
    return this.adminService.updateVariety(id, body);
  }

  @Delete('varieties/:id')
  @ApiOperation({ summary: 'Delete a crop variety from MongoDB' })
  deleteVariety(@Param('id') id: string) {
    return this.adminService.deleteVariety(id);
  }

  // --- Users & Roles ---
  @Get('users')
  @ApiOperation({ summary: 'List registered users from MongoDB' })
  listUsers() {
    return this.adminService.listUsers();
  }

  @Patch('users/:id/role')
  @ApiOperation({ summary: 'Update user role in MongoDB' })
  updateUserRole(@Param('id') id: string, @Body('role') role: string) {
    return this.adminService.updateUserRole(id, role);
  }

  // --- Expert Content Reviews ---
  @Get('content-reviews')
  @ApiOperation({ summary: 'List agricultural content review items' })
  listContentReviews() {
    return this.adminService.listContentReviews();
  }

  @Post('content-reviews')
  @ApiOperation({ summary: 'Submit content item for expert approval' })
  createContentReview(@Body() body: any) {
    return this.adminService.createContentReview(body);
  }

  @Patch('content-reviews/:id')
  @ApiOperation({ summary: 'Advance or reject expert content review workflow' })
  updateContentReviewStatus(@Param('id') id: string, @Body() body: any) {
    return this.adminService.updateContentReviewStatus(
      id,
      body.status,
      body.reviewerNoteBn,
      body.reviewedBy,
    );
  }

  // --- Admin Data Import ---
  @Post('data-import')
  @ApiOperation({ summary: 'Import verified JSON records into MongoDB & log provenance' })
  importDataset(@Body() body: any) {
    return this.adminService.importDataset(body);
  }
}
