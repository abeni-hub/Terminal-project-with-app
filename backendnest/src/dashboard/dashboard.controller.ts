import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';

@ApiTags('Dashboard')
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  @Get()
  @RequirePermissions('dashboard.view')
  @ApiOperation({ summary: 'Get admin dashboard data' })
  getDashboard() { return this.service.getDashboardData(); }

  @Get('analytics')
  @RequirePermissions('dashboard.view')
  @ApiOperation({ summary: 'Get dynamic PowerBI-style Transport Bureau & per-terminal analytics' })
  getAnalytics(
    @Query('terminalId') terminalId?: string,
    @Query('period') period?: 'today' | 'weekly' | 'monthly' | 'quarterly' | 'custom',
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('vehicleType') vehicleType?: string,
    @Query('paymentStatus') paymentStatus?: string,
  ) {
    return this.service.getBureauAnalytics({
      terminalId,
      period,
      startDate,
      endDate,
      vehicleType,
      paymentStatus,
    });
  }

  @Get('tv-board')
  @RequirePermissions('dashboard.view')
  @ApiOperation({ summary: 'Get Planner TV Display metrics with Daily/Weekly/Monthly/Yearly comparisons' })
  getTvBoard(
    @Query('period') period?: 'daily' | 'weekly' | 'monthly' | 'yearly',
    @Query('terminalId') terminalId?: string,
  ) {
    return this.service.getTvBoardAnalytics({
      period: period || 'daily',
      terminalId,
    });
  }

  @Get('dispatcher')
  @RequirePermissions('dashboard.view')
  @ApiOperation({ summary: 'Get dispatcher dashboard for current user' })
  getDispatcherDashboard(@CurrentUser('id') userId: string) {
    return this.service.getDispatcherDashboard(userId);
  }

  @Get('dispatcher/:userId')
  @RequirePermissions('dashboard.view')
  @ApiOperation({ summary: 'Get dispatcher dashboard for specific user' })
  getDispatcherDashboardById(@Param('userId') userId: string) {
    return this.service.getDispatcherDashboard(userId);
  }
}
