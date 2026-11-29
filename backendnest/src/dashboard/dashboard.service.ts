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

    const [
      terminals,
      vehicles,
      allDispatches,
      allViolations,
      allQueueEntries,
      alprEvents,
      activeAssignments,
      cameras,
    ] = await Promise.all([
      this.prisma.terminal.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.vehicle.findMany({ select: { id: true, type: true, groupId: true, plateNumber: true } }),
      this.prisma.dispatchRecord.findMany({
        where: { dispatchTime: { gte: minQueryStart, lte: rangeEnd } },
        orderBy: { dispatchTime: 'desc' },
      }),
      this.prisma.violation.findMany({
        where: { reportedAt: { gte: minQueryStart, lte: rangeEnd } },
        orderBy: { reportedAt: 'desc' },
      }),
      this.prisma.queueEntry.findMany({
        where: {
          OR: [
            { status: { in: ['WAITING', 'LOADING', 'READY_TO_DEPART', 'DETECTED_AT_EXIT'] } },
            { checkedInAt: { gte: minQueryStart, lte: rangeEnd } },
          ],
        },
        orderBy: { checkedInAt: 'desc' },
      }),
      this.prisma.recognitionEvent.findMany({
        where: {
          capturedAt: { gte: rangeStart, lte: rangeEnd },
          ...(filterTerminalId ? { terminalId: filterTerminalId } : {}),
        },
        orderBy: { capturedAt: 'desc' },
        select: { id: true, processingResult: true, terminalId: true, plateNumber: true, cameraType: true, capturedAt: true },
      }),
      this.prisma.weeklyAssignment.findMany({
        where: { status: { in: ['PUBLISHED', 'LOCKED'] } },
        select: { id: true, vehicleGroupId: true, originTerminalId: true, destinationTerminalId: true },
      }),
      this.prisma.cameraDevice.findMany({
        include: { terminal: { select: { name: true, code: true } } },
        orderBy: [{ terminalId: 'asc' }, { cameraType: 'asc' }],
      }),
    ]);

    const vehicleTypeMap = new Map<string, string>(vehicles.map((v) => [v.id, v.type]));
    const terminalNameMap = new Map<string, string>(terminals.map((t) => [t.id, t.name]));

    // Vehicles assigned to each terminal via active quarterly/weekly assignments
    const vehiclesByGroup = new Map<string, string[]>();
    for (const v of vehicles) {
      const list = vehiclesByGroup.get(v.groupId) || [];
      list.push(v.id);
      vehiclesByGroup.set(v.groupId, list);
    }
    const assignedVehiclesByTerminal = new Map<string, Set<string>>();
    for (const a of activeAssignments) {
      const vIds = vehiclesByGroup.get(a.vehicleGroupId) || [];
      for (const termKey of [a.originTerminalId, a.destinationTerminalId]) {
        if (!termKey) continue;
        const set = assignedVehiclesByTerminal.get(termKey) || new Set<string>();
        vIds.forEach((vid) => set.add(vid));
        assignedVehiclesByTerminal.set(termKey, set);
      }
    }
    const selectedAssignedVehicles = filterTerminalId
      ? assignedVehiclesByTerminal.get(filterTerminalId) || new Set<string>()
      : new Set<string>(Array.from(assignedVehiclesByTerminal.values()).flatMap((s) => Array.from(s)));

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
          (q) => q.terminalId === t.id && ['WAITING', 'LOADING', 'READY_TO_DEPART', 'DETECTED_AT_EXIT'].includes(q.status),
        ).length;
        const tLoading = allQueueEntries.filter(
          (q) => q.terminalId === t.id && q.status === 'LOADING',
        ).length;
        const tAssignedCount = (assignedVehiclesByTerminal.get(t.id) || new Set<string>()).size;
        const tPresentSet = new Set<string>([
          ...allQueueEntries
            .filter((q) => q.terminalId === t.id && ['WAITING', 'LOADING', 'READY_TO_DEPART', 'DETECTED_AT_EXIT'].includes(q.status))
            .map((q) => q.vehicleId),
          ...tTodayDispatches.map((d) => d.vehicleId),
        ]);

        let tWaitSum = 0;
        let tWaitCount = 0;
        for (const d of tPeriodDispatches) {
          if (d.entryTime && d.dispatchOutTime) {
            const m = (d.dispatchOutTime.getTime() - d.entryTime.getTime()) / 60000;
            if (m >= 0 && m < 720) {
              tWaitSum += m;
              tWaitCount++;
            }
          }
        }
        const avgWaitMinutes = tWaitCount > 0 ? Math.round(tWaitSum / tWaitCount) : 0;

        const utilPct = t.capacity > 0 ? Math.min(100, Math.round((tWaiting / t.capacity) * 100)) : 0;

        const tOps = tPeriodDispatches.length + tPeriodViolations.length;
        const tCompliance = tOps > 0 ? Number(((tPeriodDispatches.length / tOps) * 100).toFixed(1)) : 100;
        const operationalState: 'Normal' | 'Watch' =
          tCompliance < 90 || utilPct >= 80 || tPeriodViolations.filter((v) => v.status === 'OPEN' || v.status === 'PENALTY_APPLIED').length >= 5
            ? 'Watch'
            : 'Normal';
        const sharePct =
          totalBureauProfitAllTerminals > 0
            ? Number(((profitPeriod / totalBureauProfitAllTerminals) * 100).toFixed(1))
            : 0;

        return {
          terminalId: t.id,
          terminalName: t.name,
          code: t.code,
          status: t.status,
          operationalState,
          capacity: t.capacity,
          assignedVehicles: tAssignedCount,
          presentVehicles: tPresentSet.size,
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
          loadingCount: tLoading,
          avgWaitMinutes,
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

    // 8. Violations by Type & Recent Violations List (Policy: violation logged, service remains allowed)
    const vTypeViolationMap = new Map<string, { type: string; count: number; penaltyAmount: number }>();
    for (const v of periodViolations) {
      const cur = vTypeViolationMap.get(v.type) || { type: v.type, count: 0, penaltyAmount: 0 };
      cur.count += 1;
      cur.penaltyAmount = Number((cur.penaltyAmount + (v.penaltyAmount || 0)).toFixed(2));
      vTypeViolationMap.set(v.type, cur);
    }
    const violationsByType = Array.from(vTypeViolationMap.values()).sort((a, b) => b.count - a.count);

    const recentViolationsList = periodViolations.slice(0, 10).map((v) => ({
      id: v.id,
      reportedAt: v.reportedAt.toISOString(),
      time: v.reportedAt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false }),
      terminalId: v.terminalId || '',
      terminalName: (v.terminalId && terminalNameMap.get(v.terminalId)) || 'Unknown',
      plateNumber: v.plateNumber,
      type: v.type,
      severity: v.severity,
      status: v.status,
      penaltyAmount: v.penaltyAmount || v.totalAmountDue || 0,
      serviceAllowed: true,
      description: v.description,
    }));

    // 9. Cameras Overview & Health
    const scopedCameras = cameras.filter((c) => matchesTerminal(c.terminalId));
    const camerasOnline = scopedCameras.filter((c) => c.status === 'ACTIVE').length;
    const camerasOffline = scopedCameras.filter((c) => c.status !== 'ACTIVE').length;
    const cameraFeeds = scopedCameras.slice(0, 8).map((c) => ({
      id: c.id,
      name: c.name,
      code: c.code,
      terminalId: c.terminalId,
      terminalName: c.terminal?.name || terminalNameMap.get(c.terminalId) || '',
      gateName: c.gateName,
      cameraType: c.cameraType,
      sourceType: c.sourceType,
      status: c.status,
      lastHeartbeat: c.lastHeartbeat ? c.lastHeartbeat.toISOString() : null,
    }));

    // 10. Present Taxis & Today Revenue Metrics
    const presentVehiclesSet = new Set<string>([
      ...activeQueueEntries.map((q) => q.vehicleId),
      ...allDispatches
        .filter((d) => d.dispatchTime >= todayStart && matchesTerminal(d.originTerminalId) && matchesVehicleAndPayment(d))
        .map((d) => d.vehicleId),
    ]);
    const todayDispatchesScoped = allDispatches.filter(
      (d) => d.dispatchTime >= todayStart && matchesTerminal(d.originTerminalId) && matchesVehicleAndPayment(d),
    );
    const todayExitRevenue = Number(
      todayDispatchesScoped.reduce((sum, d) => sum + (d.feeAmount || 0), 0).toFixed(2),
    );

    // 11. Live Operational Activity Feed
    const activityItems: Array<{
      id: string;
      timestamp: string;
      time: string;
      title: string;
      detail: string;
      category: 'ENTRY' | 'DISPATCH' | 'VIOLATION' | 'PAYMENT';
      plateNumber?: string;
    }> = [];

    for (const d of periodDispatches.slice(0, 6)) {
      activityItems.push({
        id: `disp-${d.id}`,
        timestamp: d.dispatchTime.toISOString(),
        time: d.dispatchTime.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false }),
        title: d.paymentStatus === 'PAID' ? 'Exit dispatch & fee settled' : 'Dispatch recorded (pending fee)',
        detail: `${d.plateNumber} dispatched from ${d.originTerminalName} → ${d.destinationTerminalName} (${d.feeAmount} ETB)`,
        category: d.paymentStatus === 'PAID' ? 'PAYMENT' : 'DISPATCH',
        plateNumber: d.plateNumber,
      });
    }
    for (const v of periodViolations.slice(0, 6)) {
      const tName = (v.terminalId && terminalNameMap.get(v.terminalId)) || 'Terminal';
      activityItems.push({
        id: `viol-${v.id}`,
        timestamp: v.reportedAt.toISOString(),
        time: v.reportedAt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false }),
        title: `Violation: ${v.type.replace(/_/g, ' ')}`,
        detail: `${v.plateNumber} at ${tName} · Service remains allowed`,
        category: 'VIOLATION',
        plateNumber: v.plateNumber,
      });
    }
    for (const ev of alprEvents.slice(0, 6)) {
      const tName = terminalNameMap.get(ev.terminalId) || 'Terminal';
      activityItems.push({
        id: `alpr-${ev.id}`,
        timestamp: ev.capturedAt.toISOString(),
        time: ev.capturedAt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false }),
        title: `${ev.cameraType === 'EXIT' ? 'Exit' : 'Entry'} gate detected`,
        detail: `Plate ${ev.plateNumber} scanned at ${tName} (${ev.processingResult})`,
        category: 'ENTRY',
        plateNumber: ev.plateNumber,
      });
    }
    activityItems.sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));
    const recentActivity = activityItems.slice(0, 12);

    const pendingCount = periodDispatches.filter((d) => d.paymentStatus !== 'PAID').length;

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
        todayDispatchesCount: todayDispatchesScoped.length,
        todayExitRevenue,
        assignedTaxisCount: selectedAssignedVehicles.size,
        presentTaxisCount: presentVehiclesSet.size,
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
        camerasTotal: scopedCameras.length,
        camerasOnline,
        camerasOffline,
        pendingPaymentsCount: pendingCount,
        alertsCount: openViolationsCount + pendingCount + camerasOffline,
      },
      timeSeries,
      terminalBreakdown,
      routePerformance,
      vehicleTypeBreakdown,
      paymentStatusBreakdown,
      dispatcherLeaderboard,
      peakHours: hourBuckets,
      violationsByType,
      recentViolations: recentViolationsList,
      cameras: cameraFeeds,
      recentActivity,
    };
  }

  async getTvBoardAnalytics(params: { period?: string; terminalId?: string }) {
    const period = (['daily', 'weekly', 'monthly', 'yearly'].includes((params.period || '').toLowerCase())
      ? (params.period || 'daily').toLowerCase()
      : 'daily') as 'daily' | 'weekly' | 'monthly' | 'yearly';
    const filterTerminalId = params.terminalId && params.terminalId !== 'ALL' ? params.terminalId : undefined;

    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);

    const yesterdayStart = new Date(todayStart);
    yesterdayStart.setDate(yesterdayStart.getDate() - 1);

    const weekStart = new Date(todayStart);
    weekStart.setDate(weekStart.getDate() - 6);
    const prevWeekStart = new Date(weekStart);
    prevWeekStart.setDate(prevWeekStart.getDate() - 7);

    const monthStart = new Date(todayStart);
    monthStart.setDate(monthStart.getDate() - 29);
    const prevMonthStart = new Date(monthStart);
    prevMonthStart.setDate(prevMonthStart.getDate() - 30);

    const yearStart = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
    const prevYearStart = new Date(now.getFullYear() - 1, 0, 1, 0, 0, 0, 0);
    const prevYearSameDayEnd = new Date(now);
    prevYearSameDayEnd.setFullYear(now.getFullYear() - 1);

    const [terminals, vehicles, allDispatches, allViolations, activeQueue] = await Promise.all([
      this.prisma.terminal.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.vehicle.findMany({ select: { id: true, type: true, capacity: true } }),
      this.prisma.dispatchRecord.findMany({
        where: { dispatchTime: { gte: prevYearStart, lte: now } },
        orderBy: { dispatchTime: 'asc' },
      }),
      this.prisma.violation.findMany({
        where: { reportedAt: { gte: prevYearStart, lte: now } },
      }),
      this.prisma.queueEntry.findMany({
        where: { status: { in: ['WAITING', 'LOADING', 'READY_TO_DEPART'] } },
      }),
    ]);

    const vehicleMap = new Map<string, { type: string; capacity: number }>(
      vehicles.map((v) => [v.id, { type: v.type, capacity: v.capacity || 14 }]),
    );

    const matchTerm = (tId?: string | null) => (!filterTerminalId ? true : tId === filterTerminalId);

    const sumWindow = (start: Date, end: Date) => {
      const ds = allDispatches.filter((d) => d.dispatchTime >= start && d.dispatchTime < end && matchTerm(d.originTerminalId));
      const vs = allViolations.filter((v) => v.reportedAt >= start && v.reportedAt < end && matchTerm(v.terminalId));
      const dispatchRev = ds.reduce((s, d) => s + (d.feeAmount || 0), 0);
      const penaltyRev = vs.reduce((s, v) => s + (v.penaltyAmount || 0), 0);
      const profit = Number((dispatchRev + penaltyRev).toFixed(2));
      const seats = ds.reduce((s, d) => s + (vehicleMap.get(d.vehicleId)?.capacity || 14), 0);
      const ops = ds.length + vs.length;
      const compliance = ops > 0 ? Number(((ds.length / ops) * 100).toFixed(1)) : 100;
      return { profit, dispatchRev: Number(dispatchRev.toFixed(2)), penaltyRev: Number(penaltyRev.toFixed(2)), trips: ds.length, seats, violations: vs.length, compliance, dispatches: ds, viols: vs };
    };

    const calcDelta = (curr: number, prev: number) =>
      prev > 0 ? Number((((curr - prev) / prev) * 100).toFixed(1)) : curr > 0 ? 100 : 0;

    // Horizon Benchmarks (Always shown on TV for comparison to yesterday / last week / last month / last year)
    const dailyCur = sumWindow(todayStart, new Date(now.getTime() + 1000));
    const dailyPrev = sumWindow(yesterdayStart, todayStart);

    const weeklyCur = sumWindow(weekStart, new Date(now.getTime() + 1000));
    const weeklyPrev = sumWindow(prevWeekStart, weekStart);

    const monthlyCur = sumWindow(monthStart, new Date(now.getTime() + 1000));
    const monthlyPrev = sumWindow(prevMonthStart, monthStart);

    const yearlyCur = sumWindow(yearStart, new Date(now.getTime() + 1000));
    const yearlyPrev = sumWindow(prevYearStart, prevYearSameDayEnd);

    const activeWindow =
      period === 'daily'
        ? { cur: dailyCur, prev: dailyPrev, curLabel: 'Today', prevLabel: 'Yesterday' }
        : period === 'weekly'
        ? { cur: weeklyCur, prev: weeklyPrev, curLabel: 'This Week', prevLabel: 'Last Week' }
        : period === 'monthly'
        ? { cur: monthlyCur, prev: monthlyPrev, curLabel: 'This Month', prevLabel: 'Last Month' }
        : { cur: yearlyCur, prev: yearlyPrev, curLabel: 'This Year', prevLabel: 'Last Year' };

    // Build Current vs Previous Period Comparison Trend Chart
    const comparisonTrend: Array<{
      label: string;
      currentProfit: number;
      previousProfit: number;
      currentLoads: number;
      previousLoads: number;
      currentTrips: number;
      previousTrips: number;
    }> = [];

    if (period === 'daily') {
      for (let h = 0; h <= 23; h++) {
        const curHrDs = dailyCur.dispatches.filter((d) => d.dispatchTime.getHours() === h);
        const prevHrDs = dailyPrev.dispatches.filter((d) => d.dispatchTime.getHours() === h);
        const curHrVs = dailyCur.viols.filter((v) => v.reportedAt.getHours() === h);
        const prevHrVs = dailyPrev.viols.filter((v) => v.reportedAt.getHours() === h);
        comparisonTrend.push({
          label: `${String(h).padStart(2, '0')}:00`,
          currentProfit: Number((curHrDs.reduce((s, d) => s + d.feeAmount, 0) + curHrVs.reduce((s, v) => s + (v.penaltyAmount || 0), 0)).toFixed(2)),
          previousProfit: Number((prevHrDs.reduce((s, d) => s + d.feeAmount, 0) + prevHrVs.reduce((s, v) => s + (v.penaltyAmount || 0), 0)).toFixed(2)),
          currentLoads: curHrDs.reduce((s, d) => s + (vehicleMap.get(d.vehicleId)?.capacity || 14), 0),
          previousLoads: prevHrDs.reduce((s, d) => s + (vehicleMap.get(d.vehicleId)?.capacity || 14), 0),
          currentTrips: curHrDs.length,
          previousTrips: prevHrDs.length,
        });
      }
    } else if (period === 'weekly' || period === 'monthly') {
      const days = period === 'weekly' ? 7 : 30;
      const curStart = period === 'weekly' ? weekStart : monthStart;
      const prevStart = period === 'weekly' ? prevWeekStart : prevMonthStart;
      for (let i = 0; i < days; i++) {
        const cDay = new Date(curStart);
        cDay.setDate(curStart.getDate() + i);
        const cNext = new Date(cDay);
        cNext.setDate(cDay.getDate() + 1);

        const pDay = new Date(prevStart);
        pDay.setDate(prevStart.getDate() + i);
        const pNext = new Date(pDay);
        pNext.setDate(pDay.getDate() + 1);

        const cStats = sumWindow(cDay, cNext);
        const pStats = sumWindow(pDay, pNext);
        comparisonTrend.push({
          label: period === 'weekly' ? cDay.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' }) : cDay.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          currentProfit: cStats.profit,
          previousProfit: pStats.profit,
          currentLoads: cStats.seats,
          previousLoads: pStats.seats,
          currentTrips: cStats.trips,
          previousTrips: pStats.trips,
        });
      }
    } else {
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      for (let m = 0; m < 12; m++) {
        const cMStart = new Date(now.getFullYear(), m, 1, 0, 0, 0, 0);
        const cMEnd = new Date(now.getFullYear(), m + 1, 1, 0, 0, 0, 0);
        const pMStart = new Date(now.getFullYear() - 1, m, 1, 0, 0, 0, 0);
        const pMEnd = new Date(now.getFullYear() - 1, m + 1, 1, 0, 0, 0, 0);
        const cStats = sumWindow(cMStart, cMEnd);
        const pStats = sumWindow(pMStart, pMEnd);
        comparisonTrend.push({
          label: monthNames[m],
          currentProfit: cStats.profit,
          previousProfit: pStats.profit,
          currentLoads: cStats.seats,
          previousLoads: pStats.seats,
          currentTrips: cStats.trips,
          previousTrips: pStats.trips,
        });
      }
    }

    // Terminal Status Wall (live queue, load level, capacity, profit)
    const activeStartDate =
      period === 'daily' ? todayStart : period === 'weekly' ? weekStart : period === 'monthly' ? monthStart : yearStart;

    const terminalStatuses = terminals.map((t) => {
      const qEntries = activeQueue.filter((q) => q.terminalId === t.id);
      const waitingCount = qEntries.filter((q) => q.status === 'WAITING').length;
      const loadingCount = qEntries.filter((q) => q.status === 'LOADING' || q.status === 'READY_TO_DEPART').length;
      const activeLoadCount = qEntries.length;
      const utilizationPct = t.capacity > 0 ? Math.min(100, Math.round((activeLoadCount / t.capacity) * 100)) : 0;
      const loadLevel = utilizationPct >= 85 ? 'CONGESTED' : utilizationPct >= 50 ? 'BUSY' : 'NORMAL';

      const tTodayDs = allDispatches.filter((d) => d.originTerminalId === t.id && d.dispatchTime >= todayStart);
      const tTodayVs = allViolations.filter((v) => v.terminalId === t.id && v.reportedAt >= todayStart);
      const profitToday = Number((tTodayDs.reduce((s, d) => s + d.feeAmount, 0) + tTodayVs.reduce((s, v) => s + (v.penaltyAmount || 0), 0)).toFixed(2));

      const tPeriodDs = allDispatches.filter((d) => d.originTerminalId === t.id && d.dispatchTime >= activeStartDate);
      const tPeriodVs = allViolations.filter((v) => v.terminalId === t.id && v.reportedAt >= activeStartDate);
      const profitPeriod = Number((tPeriodDs.reduce((s, d) => s + d.feeAmount, 0) + tPeriodVs.reduce((s, v) => s + (v.penaltyAmount || 0), 0)).toFixed(2));
      const seatsMovedPeriod = tPeriodDs.reduce((s, d) => s + (vehicleMap.get(d.vehicleId)?.capacity || 14), 0);
      const ops = tPeriodDs.length + tPeriodVs.length;
      const compliancePct = ops > 0 ? Number(((tPeriodDs.length / ops) * 100).toFixed(1)) : 100;

      return {
        terminalId: t.id,
        name: t.name,
        code: t.code,
        status: t.status,
        loadLevel,
        capacity: t.capacity,
        waitingCount,
        loadingCount,
        activeLoadCount,
        utilizationPct,
        profitToday,
        profitPeriod,
        dispatchesPeriod: tPeriodDs.length,
        seatsMovedPeriod,
        compliancePct,
      };
    });

    // Fleet Loads Breakdown
    const fleetAgg = new Map<string, { type: string; trips: number; seats: number; revenue: number }>();
    for (const d of activeWindow.cur.dispatches) {
      const info = vehicleMap.get(d.vehicleId) || { type: 'MINIBUS', capacity: 14 };
      const cur = fleetAgg.get(info.type) || { type: info.type, trips: 0, seats: 0, revenue: 0 };
      cur.trips += 1;
      cur.seats += info.capacity;
      cur.revenue = Number((cur.revenue + (d.feeAmount || 0)).toFixed(2));
      fleetAgg.set(info.type, cur);
    }

    // Route Loads Breakdown
    const routeAgg = new Map<string, { route: string; trips: number; seats: number; revenue: number }>();
    for (const d of activeWindow.cur.dispatches) {
      const rName = `${d.originTerminalName} → ${d.destinationTerminalName}`;
      const info = vehicleMap.get(d.vehicleId) || { type: 'MINIBUS', capacity: 14 };
      const cur = routeAgg.get(rName) || { route: rName, trips: 0, seats: 0, revenue: 0 };
      cur.trips += 1;
      cur.seats += info.capacity;
      cur.revenue = Number((cur.revenue + (d.feeAmount || 0)).toFixed(2));
      routeAgg.set(rName, cur);
    }

    const activeQueueFiltered = activeQueue.filter((q) => matchTerm(q.terminalId));
    const totalCapFiltered = filterTerminalId
      ? terminals.find((t) => t.id === filterTerminalId)?.capacity || 50
      : terminals.reduce((s, t) => s + (t.capacity || 0), 0) || 100;

    return {
      period,
      terminalId: filterTerminalId || 'ALL',
      terminalName: filterTerminalId
        ? terminals.find((t) => t.id === filterTerminalId)?.name || filterTerminalId
        : 'All Transport Terminals',
      terminals: terminals.map((t) => ({ id: t.id, name: t.name, code: t.code })),
      generatedAt: now.toISOString(),
      labels: {
        current: activeWindow.curLabel,
        previous: activeWindow.prevLabel,
      },
      hero: {
        profit: activeWindow.cur.profit,
        previousProfit: activeWindow.prev.profit,
        profitDeltaPct: calcDelta(activeWindow.cur.profit, activeWindow.prev.profit),
        trips: activeWindow.cur.trips,
        previousTrips: activeWindow.prev.trips,
        tripsDeltaPct: calcDelta(activeWindow.cur.trips, activeWindow.prev.trips),
        seatsMoved: activeWindow.cur.seats,
        previousSeatsMoved: activeWindow.prev.seats,
        loadsDeltaPct: calcDelta(activeWindow.cur.seats, activeWindow.prev.seats),
        activeQueueCount: activeQueueFiltered.length,
        totalCapacity: totalCapFiltered,
        utilizationPct: Math.min(100, Math.round((activeQueueFiltered.length / Math.max(1, totalCapFiltered)) * 100)),
        compliancePct: activeWindow.cur.compliance,
        violations: activeWindow.cur.violations,
      },
      horizonComparisons: [
        {
          horizon: 'Daily (Today vs Yesterday)',
          currentProfit: dailyCur.profit,
          previousProfit: dailyPrev.profit,
          profitDeltaPct: calcDelta(dailyCur.profit, dailyPrev.profit),
          currentTrips: dailyCur.trips,
          previousTrips: dailyPrev.trips,
          currentLoads: dailyCur.seats,
          previousLoads: dailyPrev.seats,
        },
        {
          horizon: 'Weekly (7D vs Last Week)',
          currentProfit: weeklyCur.profit,
          previousProfit: weeklyPrev.profit,
          profitDeltaPct: calcDelta(weeklyCur.profit, weeklyPrev.profit),
          currentTrips: weeklyCur.trips,
          previousTrips: weeklyPrev.trips,
          currentLoads: weeklyCur.seats,
          previousLoads: weeklyPrev.seats,
        },
        {
          horizon: 'Monthly (30D vs Last Month)',
          currentProfit: monthlyCur.profit,
          previousProfit: monthlyPrev.profit,
          profitDeltaPct: calcDelta(monthlyCur.profit, monthlyPrev.profit),
          currentTrips: monthlyCur.trips,
          previousTrips: monthlyPrev.trips,
          currentLoads: monthlyCur.seats,
          previousLoads: monthlyPrev.seats,
        },
        {
          horizon: 'Yearly (YTD vs Last Year)',
          currentProfit: yearlyCur.profit,
          previousProfit: yearlyPrev.profit,
          profitDeltaPct: calcDelta(yearlyCur.profit, yearlyPrev.profit),
          currentTrips: yearlyCur.trips,
          previousTrips: yearlyPrev.trips,
          currentLoads: yearlyCur.seats,
          previousLoads: yearlyPrev.seats,
        },
      ],
      comparisonTrend,
      terminalStatuses,
      fleetLoads: Array.from(fleetAgg.values()).sort((a, b) => b.seats - a.seats),
      routeLoads: Array.from(routeAgg.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 8),
    };
  }
}
