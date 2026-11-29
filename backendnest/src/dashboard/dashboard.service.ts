import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboardData() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [
      vehiclesInQueue,
      vehiclesDispatchedToday,
      activeRoutes,
      activeTerminals,
      activeDispatchers,
      violationsToday,
      offlineDevices,
      pendingDevices,
      activeAssignments,
      revenueToday,
      recentDispatches,
      recentViolations,
      recentAuditLogs,
      recentOverrides,
    ] = await Promise.all([
      this.prisma.queueEntry.count({ where: { status: 'WAITING' } }),
      this.prisma.dispatchRecord.count({ where: { dispatchTime: { gte: today } } }),
      this.prisma.route.count({ where: { status: 'ACTIVE' } }),
      this.prisma.terminal.count({ where: { status: 'OPERATIONAL' } }),
      this.prisma.user.count({ where: { role: { name: 'DISPATCHER' }, status: 'ACTIVE' } }),
      this.prisma.violation.count({ where: { reportedAt: { gte: today } } }),
      this.prisma.device.count({ where: { status: 'OFFLINE' } }),
      this.prisma.device.count({ where: { status: 'PENDING' } }),
      this.prisma.weeklyAssignment.count({ where: { status: 'PUBLISHED' } }),
      this.prisma.dispatchRecord.aggregate({ where: { dispatchTime: { gte: today } }, _sum: { feeAmount: true } }),
      this.prisma.dispatchRecord.findMany({ take: 5, orderBy: { dispatchTime: 'desc' } }),
      this.prisma.violation.findMany({ take: 5, orderBy: { reportedAt: 'desc' } }),
      this.prisma.auditLog.findMany({ take: 5, orderBy: { timestamp: 'desc' } }),
      this.prisma.override.findMany({ take: 5, orderBy: { createdAt: 'desc' } }),
    ]);

    // Generate 7-day dispatch trend
    const dispatchTrend = await Promise.all(
      Array.from({ length: 7 }, async (_, i) => {
        const date = new Date();
        date.setDate(date.getDate() - (6 - i));
        date.setHours(0, 0, 0, 0);
        const nextDate = new Date(date);
        nextDate.setDate(nextDate.getDate() + 1);
        const count = await this.prisma.dispatchRecord.count({ where: { dispatchTime: { gte: date, lt: nextDate } } });
        return { date: date.toLocaleDateString('en-US', { weekday: 'short' }), value: count };
      }),
    );

    // Generate 7-day queue trend
    const queueTrend = await Promise.all(
      Array.from({ length: 7 }, async (_, i) => {
        const date = new Date();
        date.setDate(date.getDate() - (6 - i));
        date.setHours(0, 0, 0, 0);
        const nextDate = new Date(date);
        nextDate.setDate(nextDate.getDate() + 1);
        const count = await this.prisma.queueEntry.count({ where: { checkedInAt: { gte: date, lt: nextDate } } });
        return { date: date.toLocaleDateString('en-US', { weekday: 'short' }), value: count };
      }),
    );

    // Populate terminalUtilization & violationsByRoute from live DB
    const [allTerminalsList, activeQueueEntries, recentViolationsGrouped] = await Promise.all([
      this.prisma.terminal.findMany({ select: { id: true, name: true, capacity: true } }),
      this.prisma.queueEntry.groupBy({
        by: ['terminalId'],
        where: { status: { in: ['WAITING', 'LOADING'] } },
        _count: { _all: true },
      }),
      this.prisma.violation.groupBy({
        by: ['terminalId'],
        _count: { _all: true },
      }),
    ]);

    const queueCountByTerminal = new Map(activeQueueEntries.map((q) => [q.terminalId, q._count._all]));
    const terminalNameById = new Map(allTerminalsList.map((t) => [t.id, t.name]));

    const terminalUtilization = allTerminalsList.map((t) => {
      const count = queueCountByTerminal.get(t.id) || 0;
      const util = t.capacity > 0 ? Math.min(100, Math.round((count / t.capacity) * 100)) : count;
      return { terminal: t.name, utilization: util || count };
    });

    const violationsByRoute = recentViolationsGrouped
      .filter((v) => v.terminalId)
      .map((v) => ({
        route: terminalNameById.get(v.terminalId!) || v.terminalId!,
        count: v._count._all,
      }));

    return {
      stats: {
        vehiclesInQueue,
        vehiclesDispatchedToday,
        activeRoutes,
        activeTerminals,
        activeDispatchers,
        violationsToday,
        offlineDevices,
        pendingSyncActions: pendingDevices,
        activeAssignments,
        dispatchRevenueToday: revenueToday._sum.feeAmount || 0,
      },
      dispatchTrend,
      queueTrend,
      violationsByRoute,
      terminalUtilization,
      dailyActivity: dispatchTrend,
      recentDispatches: recentDispatches.map((d) => ({
        id: d.id, plateNumber: d.plateNumber,
        route: `${d.originTerminalName} - ${d.destinationTerminalName}`,
        terminal: d.originTerminalName, dispatcher: d.dispatcherName,
        dispatchedAt: d.dispatchTime.toISOString(), status: 'DISPATCHED',
      })),
      recentViolations: recentViolations.map((v) => ({
        id: v.id, vehicleId: v.vehicleId, plateNumber: v.plateNumber,
        assignmentId: v.assignmentId || undefined, routeId: v.routeId || undefined,
        terminalId: v.terminalId || undefined, type: v.type, description: v.description,
        severity: v.severity, status: v.status, reportedBy: v.reportedBy,
        reportedAt: v.reportedAt.toISOString(), resolvedAt: v.resolvedAt?.toISOString(),
        resolution: v.resolution || undefined,
      })),
      recentAuditLogs: recentAuditLogs.map((a) => ({
        id: a.id, actor: a.actor, action: a.action, entity: a.entity,
        entityId: a.entityId, details: a.details, ipAddress: a.ipAddress || undefined,
        timestamp: a.timestamp.toISOString(),
      })),
      recentOverrides: recentOverrides.map((o) => ({
        id: o.id, requestedBy: o.requestedBy, action: o.action, reason: o.reason,
        assignmentId: o.assignmentId || undefined, status: o.status,
        approvedBy: o.approvedBy || undefined, approvedAt: o.approvedAt?.toISOString(),
        auditRef: o.auditRef || undefined, createdAt: o.createdAt.toISOString(),
      })),
    };
  }

  async getDispatcherDashboard(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { terminal: true } });
    if (!user) return null;

    const now = new Date();
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - now.getDay() + 1);
    weekStart.setHours(0, 0, 0, 0);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const { getCurrentQuarter } = require('../common/utils/date.util');
    const currentQuarter = getCurrentQuarter();

    const userAssignments = await this.prisma.weeklyAssignment.findMany({
      where: {
        dispatcherIds: { has: userId },
        status: { in: ['PUBLISHED', 'LOCKED'] },
        OR: [
          { weekNumber: currentQuarter },
          { weekStart: { lte: now }, weekEnd: { gte: now } },
        ],
      },
    });

    const assignmentIds = userAssignments.map((a) => a.id);

    const [liveQueue, userDispatchesToday, weeklyRevenue, recentHistory] = await Promise.all([
      this.prisma.queueEntry.findMany({ where: { assignmentId: { in: assignmentIds }, status: 'WAITING' }, orderBy: { position: 'asc' } }),
      this.prisma.dispatchRecord.findMany({ where: { dispatcherId: userId, dispatchTime: { gte: today } } }),
      this.prisma.dispatchRecord.aggregate({ where: { dispatcherId: userId, dispatchTime: { gte: weekStart } }, _sum: { feeAmount: true } }),
      this.prisma.dispatchRecord.findMany({ where: { dispatcherId: userId }, take: 10, orderBy: { dispatchTime: 'desc' } }),
    ]);

    const dailyRevenue = userDispatchesToday.reduce((sum, d) => sum + d.feeAmount, 0);

    // Build assignment info
    const todayAssignments = await Promise.all(
      userAssignments.map(async (a) => {
        const origin = await this.prisma.terminal.findUnique({ where: { id: a.originTerminalId } });
        const dest = await this.prisma.terminal.findUnique({ where: { id: a.destinationTerminalId } });
        const group = await this.prisma.vehicleGroup.findUnique({ where: { id: a.vehicleGroupId } });
        return {
          assignmentId: a.id,
          route: `${origin?.name} - ${dest?.name}`,
          vehicleGroup: group?.name || '',
          originTerminal: origin?.name || '',
          destinationTerminal: dest?.name || '',
        };
      }),
    );

    return {
      todayAssignments,
      assignedTerminal: user.terminal?.name || '',
      assignedRoutes: todayAssignments.map((a) => a.route),
      assignedVehicleGroups: [...new Set(todayAssignments.map((a) => a.vehicleGroup))],
      liveQueue: liveQueue.map((q) => ({ position: q.position, plateNumber: q.plateNumber, status: q.status })),
      vehiclesWaiting: liveQueue.length,
      vehiclesDispatchedToday: userDispatchesToday.length,
      dispatchRevenueToday: dailyRevenue,
      dispatchRevenueWeek: weeklyRevenue._sum.feeAmount || 0,
      recentDispatchHistory: recentHistory.map((r) => ({
        id: r.id, vehicleId: r.vehicleId, plateNumber: r.plateNumber,
        vehicleGroupId: r.vehicleGroupId, vehicleGroupName: r.vehicleGroupName,
        originTerminalId: r.originTerminalId, originTerminalName: r.originTerminalName,
        destinationTerminalId: r.destinationTerminalId, destinationTerminalName: r.destinationTerminalName,
        dispatcherId: r.dispatcherId, dispatcherName: r.dispatcherName,
        dispatchTime: r.dispatchTime.toISOString(), queuePosition: r.queuePosition,
        feeAmount: r.feeAmount, feeRuleId: r.feeRuleId,
        deviceId: r.deviceId || undefined, auditRef: r.auditRef,
      })),
      dispatchRevenue: {
        daily: dailyRevenue,
        weekly: weeklyRevenue._sum.feeAmount || 0,
        monthly: weeklyRevenue._sum.feeAmount || 0,
        byTerminal: [{ terminal: user.terminal?.name || '', revenue: dailyRevenue }],
        byRoute: todayAssignments.map((a) => ({ route: a.route, revenue: 0 })),
        byDispatcher: [{ dispatcher: user.name, revenue: dailyRevenue }],
        trend: Array.from({ length: 7 }, (_, i) => {
          const d = new Date();
          d.setDate(d.getDate() - (6 - i));
          return { date: d.toLocaleDateString('en-US', { weekday: 'short' }), revenue: 0 };
        }),
      },
    };
  }

  private resolveAnalyticsWindow(params: {
    period?: string;
    startDate?: string;
    endDate?: string;
  }) {
    const now = new Date();
    const period = (params.period || 'weekly').toLowerCase();
    let rangeStart = new Date(now);
    let rangeEnd = new Date(now);

    if (period === 'today') {
      rangeStart.setHours(0, 0, 0, 0);
    } else if (period === 'monthly') {
      rangeStart.setDate(now.getDate() - 29);
      rangeStart.setHours(0, 0, 0, 0);
    } else if (period === 'quarterly') {
      rangeStart.setDate(now.getDate() - 89);
      rangeStart.setHours(0, 0, 0, 0);
    } else if (period === 'custom' && params.startDate && params.endDate) {
      rangeStart = new Date(params.startDate);
      rangeStart.setHours(0, 0, 0, 0);
      rangeEnd = new Date(params.endDate);
      rangeEnd.setHours(23, 59, 59, 999);
    } else {
      // weekly default: last 7 days
      rangeStart.setDate(now.getDate() - 6);
      rangeStart.setHours(0, 0, 0, 0);
    }

    const durationMs = Math.max(24 * 3600 * 1000, rangeEnd.getTime() - rangeStart.getTime());
    const prevRangeEnd = new Date(rangeStart.getTime() - 1);
    const prevRangeStart = new Date(prevRangeEnd.getTime() - durationMs);

    return { period, rangeStart, rangeEnd, prevRangeStart, prevRangeEnd };
  }

  async getBureauAnalytics(params: {
    terminalId?: string;
    period?: string;
    startDate?: string;
    endDate?: string;
    vehicleType?: string;
    paymentStatus?: string;
  }) {
    const { period, rangeStart, rangeEnd, prevRangeStart, prevRangeEnd } = this.resolveAnalyticsWindow(params);
    const filterTerminalId = params.terminalId && params.terminalId !== 'ALL' ? params.terminalId : undefined;
    const filterVehicleType = params.vehicleType && params.vehicleType !== 'ALL' ? params.vehicleType : undefined;
    const filterPaymentStatus = params.paymentStatus && params.paymentStatus !== 'ALL' ? params.paymentStatus : undefined;

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const weekStart = new Date();
    weekStart.setDate(weekStart.getDate() - 6);
    weekStart.setHours(0, 0, 0, 0);

    // Earliest window we need to load for both period comparison and terminal leaderboard (today/week)
    const minQueryStart = new Date(Math.min(prevRangeStart.getTime(), weekStart.getTime()));

    const [terminals, vehicles, allDispatches, allViolations, allQueueEntries, alprEvents] = await Promise.all([
      this.prisma.terminal.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.vehicle.findMany({ select: { id: true, type: true } }),
      this.prisma.dispatchRecord.findMany({
        where: { dispatchTime: { gte: minQueryStart, lte: rangeEnd } },
        orderBy: { dispatchTime: 'asc' },
      }),
      this.prisma.violation.findMany({
        where: { reportedAt: { gte: minQueryStart, lte: rangeEnd } },
      }),
      this.prisma.queueEntry.findMany({
        where: {
          OR: [
            { status: { in: ['WAITING', 'LOADING', 'READY_TO_DEPART'] } },
            { checkedInAt: { gte: rangeStart, lte: rangeEnd } },
          ],
        },
      }),
      this.prisma.recognitionEvent.findMany({
        where: {
          capturedAt: { gte: rangeStart, lte: rangeEnd },
          ...(filterTerminalId ? { terminalId: filterTerminalId } : {}),
        },
        select: { id: true, processingResult: true, terminalId: true },
      }),
    ]);

    const vehicleTypeMap = new Map<string, string>(vehicles.map((v) => [v.id, v.type]));

    // Helper predicate applying optional vehicleType & paymentStatus filters
    const matchesVehicleAndPayment = (d: any) => {
      if (filterVehicleType && vehicleTypeMap.get(d.vehicleId) !== filterVehicleType) return false;
      if (filterPaymentStatus && d.paymentStatus !== filterPaymentStatus) return false;
      return true;
    };

    const matchesTerminal = (tId?: string | null) => {
      if (!filterTerminalId) return true;
      return tId === filterTerminalId;
    };

    // Filtered period dispatches & violations (respecting ALL slicers including terminalId)
    const periodDispatches = allDispatches.filter(
      (d) =>
        d.dispatchTime >= rangeStart &&
        d.dispatchTime <= rangeEnd &&
        matchesTerminal(d.originTerminalId) &&
        matchesVehicleAndPayment(d),
    );
    const prevDispatches = allDispatches.filter(
      (d) =>
        d.dispatchTime >= prevRangeStart &&
        d.dispatchTime <= prevRangeEnd &&
        matchesTerminal(d.originTerminalId) &&
        matchesVehicleAndPayment(d),
    );

    const periodViolations = allViolations.filter(
      (v) =>
        v.reportedAt >= rangeStart &&
        v.reportedAt <= rangeEnd &&
        matchesTerminal(v.terminalId) &&
        (!filterVehicleType || vehicleTypeMap.get(v.vehicleId) === filterVehicleType),
    );
    const prevViolations = allViolations.filter(
      (v) =>
        v.reportedAt >= prevRangeStart &&
        v.reportedAt <= prevRangeEnd &&
        matchesTerminal(v.terminalId) &&
        (!filterVehicleType || vehicleTypeMap.get(v.vehicleId) === filterVehicleType),
    );

    const dispatchRevenue = periodDispatches.reduce((sum, d) => sum + (d.feeAmount || 0), 0);
    const paidRevenue = periodDispatches
      .filter((d) => d.paymentStatus === 'PAID')
      .reduce((sum, d) => sum + (d.feeAmount || 0), 0);
    const pendingRevenue = Math.max(0, dispatchRevenue - paidRevenue);
    const penaltyRevenue = periodViolations.reduce((sum, v) => sum + (v.penaltyAmount || 0), 0);
    const totalProfit = Number((dispatchRevenue + penaltyRevenue).toFixed(2));

    const prevDispatchRev = prevDispatches.reduce((sum, d) => sum + (d.feeAmount || 0), 0);
    const prevPenaltyRev = prevViolations.reduce((sum, v) => sum + (v.penaltyAmount || 0), 0);
    const prevTotalProfit = prevDispatchRev + prevPenaltyRev;
    const growthVsPreviousPct =
      prevTotalProfit > 0
        ? Number((((totalProfit - prevTotalProfit) / prevTotalProfit) * 100).toFixed(1))
        : totalProfit > 0
        ? 100
        : 0;

    // Average turnaround (minutes from entryTime/dispatchInTime to dispatchOutTime/dispatchTime)
    let turnaroundSum = 0;
    let turnaroundCount = 0;
    for (const d of periodDispatches) {
      const startRef = d.entryTime || d.dispatchInTime;
      const endRef = d.dispatchOutTime || d.dispatchTime;
      if (startRef && endRef) {
        const diffMin = (endRef.getTime() - startRef.getTime()) / 60000;
        if (diffMin >= 0 && diffMin < 720) {
          turnaroundSum += diffMin;
          turnaroundCount++;
        }
      }
    }
    const avgTurnaroundMinutes = turnaroundCount > 0 ? Math.round(turnaroundSum / turnaroundCount) : 0;

    const activeQueueEntries = allQueueEntries.filter(
      (q) => ['WAITING', 'LOADING', 'READY_TO_DEPART'].includes(q.status) && matchesTerminal(q.terminalId),
    );
    const totalCapacity = filterTerminalId
      ? terminals.find((t) => t.id === filterTerminalId)?.capacity || 50
      : terminals.reduce((sum, t) => sum + (t.capacity || 0), 0) || 100;
    const utilizationPct = Math.min(100, Math.round((activeQueueEntries.length / Math.max(1, totalCapacity)) * 100));

    const openViolationsCount = periodViolations.filter((v) => v.status === 'OPEN' || v.status === 'PENALTY_APPLIED').length;
    const totalOps = periodDispatches.length + periodViolations.length;
    const complianceRatePct = totalOps > 0 ? Number(((periodDispatches.length / totalOps) * 100).toFixed(1)) : 100;

    const acceptedAlpr = alprEvents.filter((e) => e.processingResult === 'ACCEPTED').length;
    const alprAcceptanceRate = alprEvents.length > 0 ? Number(((acceptedAlpr / alprEvents.length) * 100).toFixed(1)) : 100;

    // 2. Dynamic Time-Series Trend (hourly for today, daily for weekly/monthly, grouped for quarterly)
    const bucketMap = new Map<
      string,
      { label: string; dispatchRevenue: number; penaltyRevenue: number; totalProfit: number; dispatches: number; checkIns: number; violations: number }
    >();

    const makeBucketKey = (dt: Date): { key: string; label: string } => {
      if (period === 'today') {
        const h = dt.getHours();
        const key = String(h).padStart(2, '0');
        return { key, label: `${key}:00` };
      }
      const key = dt.toISOString().slice(0, 10);
      const label = dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      return { key, label };
    };

    if (period === 'today') {
      for (let h = 0; h <= new Date().getHours(); h++) {
        const key = String(h).padStart(2, '0');
        bucketMap.set(key, { label: `${key}:00`, dispatchRevenue: 0, penaltyRevenue: 0, totalProfit: 0, dispatches: 0, checkIns: 0, violations: 0 });
      }
    } else {
      const cursor = new Date(rangeStart);
      let safety = 0;
      while (cursor <= rangeEnd && safety < 100) {
        const { key, label } = makeBucketKey(cursor);
        if (!bucketMap.has(key)) {
          bucketMap.set(key, { label, dispatchRevenue: 0, penaltyRevenue: 0, totalProfit: 0, dispatches: 0, checkIns: 0, violations: 0 });
        }
        cursor.setDate(cursor.getDate() + 1);
        safety++;
      }
    }

    for (const d of periodDispatches) {
      const { key, label } = makeBucketKey(d.dispatchTime);
      const bucket = bucketMap.get(key) || { label, dispatchRevenue: 0, penaltyRevenue: 0, totalProfit: 0, dispatches: 0, checkIns: 0, violations: 0 };
      bucket.dispatchRevenue = Number((bucket.dispatchRevenue + (d.feeAmount || 0)).toFixed(2));
      bucket.totalProfit = Number((bucket.totalProfit + (d.feeAmount || 0)).toFixed(2));
      bucket.dispatches += 1;
      bucketMap.set(key, bucket);
    }

    for (const v of periodViolations) {
      const { key, label } = makeBucketKey(v.reportedAt);
      const bucket = bucketMap.get(key) || { label, dispatchRevenue: 0, penaltyRevenue: 0, totalProfit: 0, dispatches: 0, checkIns: 0, violations: 0 };
      const pen = v.penaltyAmount || 0;
      bucket.penaltyRevenue = Number((bucket.penaltyRevenue + pen).toFixed(2));
      bucket.totalProfit = Number((bucket.totalProfit + pen).toFixed(2));
      bucket.violations += 1;
      bucketMap.set(key, bucket);
    }

    for (const q of allQueueEntries) {
      if (q.checkedInAt >= rangeStart && q.checkedInAt <= rangeEnd && matchesTerminal(q.terminalId)) {
        const { key } = makeBucketKey(q.checkedInAt);
        const bucket = bucketMap.get(key);
        if (bucket) bucket.checkIns += 1;
      }
    }

    const timeSeries = Array.from(bucketMap.values());

    // 3. Per-Terminal Leaderboard (ALWAYS across all terminals so Megenagna & every terminal can be compared & clicked)
    const terminalDispatchesPeriod = allDispatches.filter(
      (d) => d.dispatchTime >= rangeStart && d.dispatchTime <= rangeEnd && matchesVehicleAndPayment(d),
    );
    const totalBureauProfitAllTerminals =
      terminalDispatchesPeriod.reduce((s, d) => s + (d.feeAmount || 0), 0) +
      allViolations
        .filter((v) => v.reportedAt >= rangeStart && v.reportedAt <= rangeEnd)
        .reduce((s, v) => s + (v.penaltyAmount || 0), 0);

    const terminalBreakdown = terminals
      .map((t) => {
        const tPeriodDispatches = terminalDispatchesPeriod.filter((d) => d.originTerminalId === t.id);
        const tTodayDispatches = allDispatches.filter(
          (d) => d.originTerminalId === t.id && d.dispatchTime >= todayStart && matchesVehicleAndPayment(d),
        );
        const tWeekDispatches = allDispatches.filter(
          (d) => d.originTerminalId === t.id && d.dispatchTime >= weekStart && matchesVehicleAndPayment(d),
        );

        const tPeriodViolations = allViolations.filter(
          (v) => v.terminalId === t.id && v.reportedAt >= rangeStart && v.reportedAt <= rangeEnd,
        );
        const tTodayViolations = allViolations.filter(
          (v) => v.terminalId === t.id && v.reportedAt >= todayStart,
        );
        const tWeekViolations = allViolations.filter(
          (v) => v.terminalId === t.id && v.reportedAt >= weekStart,
        );

        const tDispatchRev = tPeriodDispatches.reduce((s, d) => s + (d.feeAmount || 0), 0);
        const tPenaltyRev = tPeriodViolations.reduce((s, v) => s + (v.penaltyAmount || 0), 0);
        const profitPeriod = Number((tDispatchRev + tPenaltyRev).toFixed(2));
        const profitToday = Number(
          (
            tTodayDispatches.reduce((s, d) => s + (d.feeAmount || 0), 0) +
            tTodayViolations.reduce((s, v) => s + (v.penaltyAmount || 0), 0)
          ).toFixed(2),
        );
        const profitWeek = Number(
          (
            tWeekDispatches.reduce((s, d) => s + (d.feeAmount || 0), 0) +
            tWeekViolations.reduce((s, v) => s + (v.penaltyAmount || 0), 0)
          ).toFixed(2),
        );

        const tPaidRev = tPeriodDispatches
          .filter((d) => d.paymentStatus === 'PAID')
          .reduce((s, d) => s + (d.feeAmount || 0), 0);
        const collectionRatePct = tDispatchRev > 0 ? Number(((tPaidRev / tDispatchRev) * 100).toFixed(1)) : 100;

        const tWaiting = allQueueEntries.filter(
          (q) => q.terminalId === t.id && ['WAITING', 'LOADING', 'READY_TO_DEPART'].includes(q.status),
        ).length;
        const utilPct = t.capacity > 0 ? Math.min(100, Math.round((tWaiting / t.capacity) * 100)) : 0;

        const tOps = tPeriodDispatches.length + tPeriodViolations.length;
        const tCompliance = tOps > 0 ? Number(((tPeriodDispatches.length / tOps) * 100).toFixed(1)) : 100;
        const sharePct =
          totalBureauProfitAllTerminals > 0
            ? Number(((profitPeriod / totalBureauProfitAllTerminals) * 100).toFixed(1))
            : 0;

        return {
          terminalId: t.id,
          terminalName: t.name,
          code: t.code,
          status: t.status,
          capacity: t.capacity,
          profitToday,
          profitWeek,
          profitPeriod,
          dispatchRevenue: Number(tDispatchRev.toFixed(2)),
          penaltyRevenue: Number(tPenaltyRev.toFixed(2)),
          paidRevenue: Number(tPaidRev.toFixed(2)),
          collectionRatePct,
          dispatchesToday: tTodayDispatches.length,
          dispatchesWeek: tWeekDispatches.length,
          dispatchesPeriod: tPeriodDispatches.length,
          currentWaiting: tWaiting,
          utilizationPct: utilPct,
          violationsCount: tPeriodViolations.length,
          complianceRatePct: tCompliance,
          shareOfProfitPct: sharePct,
        };
      })
      .sort((a, b) => b.profitPeriod - a.profitPeriod || b.dispatchesPeriod - a.dispatchesPeriod);

    // 4. Route Profitability Breakdown
    const routeAgg = new Map<string, { route: string; origin: string; destination: string; dispatches: number; revenue: number }>();
    for (const d of periodDispatches) {
      const routeName = `${d.originTerminalName} → ${d.destinationTerminalName}`;
      const existing = routeAgg.get(routeName) || {
        route: routeName,
        origin: d.originTerminalName,
        destination: d.destinationTerminalName,
        dispatches: 0,
        revenue: 0,
      };
      existing.dispatches += 1;
      existing.revenue = Number((existing.revenue + (d.feeAmount || 0)).toFixed(2));
      routeAgg.set(routeName, existing);
    }
    const routePerformance = Array.from(routeAgg.values())
      .map((r) => ({
        ...r,
        avgFee: r.dispatches > 0 ? Number((r.revenue / r.dispatches).toFixed(2)) : 0,
        sharePct: dispatchRevenue > 0 ? Number(((r.revenue / dispatchRevenue) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 12);

    // 5. Vehicle Type & Payment Mix Breakdowns
    const vTypeMap = new Map<string, { type: string; dispatches: number; revenue: number }>();
    for (const d of periodDispatches) {
      const vt = vehicleTypeMap.get(d.vehicleId) || 'MINIBUS';
      const entry = vTypeMap.get(vt) || { type: vt, dispatches: 0, revenue: 0 };
      entry.dispatches += 1;
      entry.revenue = Number((entry.revenue + (d.feeAmount || 0)).toFixed(2));
      vTypeMap.set(vt, entry);
    }
    const vehicleTypeBreakdown = Array.from(vTypeMap.values()).sort((a, b) => b.revenue - a.revenue);

    const paymentStatusBreakdown = [
      {
        status: 'PAID',
        amount: Number(paidRevenue.toFixed(2)),
        count: periodDispatches.filter((d) => d.paymentStatus === 'PAID').length,
      },
      {
        status: 'PENDING',
        amount: Number(pendingRevenue.toFixed(2)),
        count: periodDispatches.filter((d) => d.paymentStatus !== 'PAID').length,
      },
    ];

    // 6. Dispatcher Performance Leaderboard
    const dispMap = new Map<string, { dispatcherId: string; dispatcherName: string; terminalName: string; dispatches: number; revenue: number }>();
    for (const d of periodDispatches) {
      const cur = dispMap.get(d.dispatcherId) || {
        dispatcherId: d.dispatcherId,
        dispatcherName: d.dispatcherName,
        terminalName: d.originTerminalName,
        dispatches: 0,
        revenue: 0,
      };
      cur.dispatches += 1;
      cur.revenue = Number((cur.revenue + (d.feeAmount || 0)).toFixed(2));
      dispMap.set(d.dispatcherId, cur);
    }
    const dispatcherLeaderboard = Array.from(dispMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);

    // 7. Peak Hours Profile (00:00 - 23:00)
    const hourBuckets = Array.from({ length: 24 }, (_, hour) => ({
      hour: `${String(hour).padStart(2, '0')}:00`,
      dispatches: 0,
      checkIns: 0,
    }));
    for (const d of periodDispatches) {
      hourBuckets[d.dispatchTime.getHours()].dispatches += 1;
    }
    for (const q of allQueueEntries) {
      if (q.checkedInAt >= rangeStart && q.checkedInAt <= rangeEnd && matchesTerminal(q.terminalId)) {
        hourBuckets[q.checkedInAt.getHours()].checkIns += 1;
      }
    }

    // 8. Violations by Type
    const vTypeViolationMap = new Map<string, { type: string; count: number; penaltyAmount: number }>();
    for (const v of periodViolations) {
      const cur = vTypeViolationMap.get(v.type) || { type: v.type, count: 0, penaltyAmount: 0 };
      cur.count += 1;
      cur.penaltyAmount = Number((cur.penaltyAmount + (v.penaltyAmount || 0)).toFixed(2));
      vTypeViolationMap.set(v.type, cur);
    }
    const violationsByType = Array.from(vTypeViolationMap.values()).sort((a, b) => b.count - a.count);

    return {
      filters: {
        terminalId: filterTerminalId || 'ALL',
        terminalName: filterTerminalId
          ? terminals.find((t) => t.id === filterTerminalId)?.name || filterTerminalId
          : 'All Transport Terminals',
        period,
        startDate: rangeStart.toISOString(),
        endDate: rangeEnd.toISOString(),
        vehicleType: filterVehicleType || 'ALL',
        paymentStatus: filterPaymentStatus || 'ALL',
        terminals: terminals.map((t) => ({ id: t.id, name: t.name, code: t.code, capacity: t.capacity, status: t.status })),
      },
      summary: {
        totalProfit,
        dispatchRevenue: Number(dispatchRevenue.toFixed(2)),
        paidRevenue: Number(paidRevenue.toFixed(2)),
        pendingRevenue: Number(pendingRevenue.toFixed(2)),
        penaltyRevenue: Number(penaltyRevenue.toFixed(2)),
        collectionRatePct: dispatchRevenue > 0 ? Number(((paidRevenue / dispatchRevenue) * 100).toFixed(1)) : 100,
        totalDispatches: periodDispatches.length,
        avgFeePerDispatch:
          periodDispatches.length > 0 ? Number((dispatchRevenue / periodDispatches.length).toFixed(2)) : 0,
        activeQueueCount: activeQueueEntries.length,
        totalCapacity,
        utilizationPct,
        violationsCount: periodViolations.length,
        openViolationsCount,
        complianceRatePct,
        alprEventsCount: alprEvents.length,
        alprAcceptanceRate,
        avgTurnaroundMinutes,
        growthVsPreviousPct,
      },
      timeSeries,
      terminalBreakdown,
      routePerformance,
      vehicleTypeBreakdown,
      paymentStatusBreakdown,
      dispatcherLeaderboard,
      peakHours: hourBuckets,
      violationsByType,
    };
  }
}
