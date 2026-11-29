import type { Violation, AuditLog, Override, DispatchRecord, DispatchRevenue } from '@/src/types/operations';

export interface DashboardStats {
  vehiclesInQueue: number;
  vehiclesDispatchedToday: number;
  activeRoutes: number;
  activeTerminals: number;
  activeDispatchers: number;
  violationsToday: number;
  offlineDevices: number;
  pendingSyncActions: number;
  activeAssignments: number;
  dispatchRevenueToday: number;
}

export interface TrendPoint {
  date: string;
  value: number;
}

export interface ViolationByRoute {
  route: string;
  count: number;
}

export interface TerminalUtilization {
  terminal: string;
  utilization: number;
}

export interface RecentDispatch {
  id: string;
  plateNumber: string;
  route: string;
  terminal: string;
  dispatcher: string;
  dispatchedAt: string;
  status: string;
}

export interface DashboardData {
  stats: DashboardStats;
  dispatchTrend: TrendPoint[];
  queueTrend: TrendPoint[];
  violationsByRoute: ViolationByRoute[];
  terminalUtilization: TerminalUtilization[];
  dailyActivity: TrendPoint[];
  recentDispatches: RecentDispatch[];
  recentViolations: Violation[];
  recentAuditLogs: AuditLog[];
  recentOverrides: Override[];
}

export interface DispatcherAssignmentInfo {
  assignmentId: string;
  route: string;
  vehicleGroup: string;
  originTerminal: string;
  destinationTerminal: string;
}

export interface DispatcherDashboardData {
  todayAssignments: DispatcherAssignmentInfo[];
  assignedTerminal: string;
  assignedRoutes: string[];
  assignedVehicleGroups: string[];
  liveQueue: { position: number; plateNumber: string; status: string }[];
  vehiclesWaiting: number;
  vehiclesDispatchedToday: number;
  dispatchRevenueToday: number;
  dispatchRevenueWeek: number;
  recentDispatchHistory: DispatchRecord[];
  dispatchRevenue: DispatchRevenue;
}

export interface TerminalBreakdownItem {
  terminalId: string;
  terminalName: string;
  code: string;
  status: string;
  operationalState?: 'Normal' | 'Watch';
  capacity: number;
  assignedVehicles?: number;
  presentVehicles?: number;
  profitToday: number;
  profitWeek: number;
  profitPeriod: number;
  dispatchRevenue: number;
  penaltyRevenue: number;
  paidRevenue: number;
  collectionRatePct: number;
  dispatchesToday: number;
  dispatchesWeek: number;
  dispatchesPeriod: number;
  currentWaiting: number;
  loadingCount?: number;
  avgWaitMinutes?: number;
  utilizationPct: number;
  violationsCount: number;
  complianceRatePct: number;
  shareOfProfitPct: number;
}

export interface BureauRecentViolationItem {
  id: string;
  reportedAt: string;
  time: string;
  terminalId: string;
  terminalName: string;
  plateNumber: string;
  type: string;
  severity: string;
  status: string;
  penaltyAmount: number;
  serviceAllowed: boolean;
  description: string;
}

export interface BureauCameraFeedItem {
  id: string;
  name: string;
  code: string;
  terminalId: string;
  terminalName: string;
  gateName: string;
  cameraType: 'ENTRY' | 'EXIT' | 'SURVEILLANCE';
  sourceType: string;
  status: 'ACTIVE' | 'INACTIVE' | 'MAINTENANCE' | 'OFFLINE';
  lastHeartbeat: string | null;
}

export interface BureauActivityItem {
  id: string;
  timestamp: string;
  time: string;
  title: string;
  detail: string;
  category: 'ENTRY' | 'DISPATCH' | 'VIOLATION' | 'PAYMENT';
  plateNumber?: string;
}

export interface BureauAnalyticsData {
  filters: {
    terminalId: string;
    terminalName: string;
    period: 'today' | 'weekly' | 'monthly' | 'quarterly' | 'custom';
    startDate: string;
    endDate: string;
    vehicleType: string;
    paymentStatus: string;
    terminals: Array<{ id: string; name: string; code: string; capacity: number; status: string }>;
  };
  summary: {
    totalProfit: number;
    dispatchRevenue: number;
    paidRevenue: number;
    pendingRevenue: number;
    penaltyRevenue: number;
    collectionRatePct: number;
    totalDispatches: number;
    todayDispatchesCount?: number;
    todayExitRevenue?: number;
    assignedTaxisCount?: number;
    presentTaxisCount?: number;
    avgFeePerDispatch: number;
    activeQueueCount: number;
    totalCapacity: number;
    utilizationPct: number;
    violationsCount: number;
    openViolationsCount: number;
    complianceRatePct: number;
    alprEventsCount: number;
    alprAcceptanceRate: number;
    avgTurnaroundMinutes: number;
    growthVsPreviousPct: number;
    camerasTotal?: number;
    camerasOnline?: number;
    camerasOffline?: number;
    pendingPaymentsCount?: number;
    alertsCount?: number;
  };
  timeSeries: Array<{
    label: string;
    dispatchRevenue: number;
    penaltyRevenue: number;
    totalProfit: number;
    dispatches: number;
    checkIns: number;
    violations: number;
  }>;
  terminalBreakdown: TerminalBreakdownItem[];
  routePerformance: Array<{
    route: string;
    origin: string;
    destination: string;
    dispatches: number;
    revenue: number;
    avgFee: number;
    sharePct: number;
  }>;
  vehicleTypeBreakdown: Array<{ type: string; dispatches: number; revenue: number }>;
  paymentStatusBreakdown: Array<{ status: string; amount: number; count: number }>;
  dispatcherLeaderboard: Array<{
    dispatcherId: string;
    dispatcherName: string;
    terminalName: string;
    dispatches: number;
    revenue: number;
  }>;
  peakHours: Array<{ hour: string; dispatches: number; checkIns: number }>;
  violationsByType: Array<{ type: string; count: number; penaltyAmount: number }>;
  recentViolations?: BureauRecentViolationItem[];
  cameras?: BureauCameraFeedItem[];
  recentActivity?: BureauActivityItem[];
}

export interface TvTerminalStatus {
  terminalId: string;
  name: string;
  code: string;
  status: string;
  loadLevel: 'NORMAL' | 'BUSY' | 'CONGESTED';
  capacity: number;
  waitingCount: number;
  loadingCount: number;
  activeLoadCount: number;
  utilizationPct: number;
  profitToday: number;
  profitPeriod: number;
  dispatchesPeriod: number;
  seatsMovedPeriod: number;
  compliancePct: number;
}

export interface TvHorizonComparison {
  horizon: string;
  currentProfit: number;
  previousProfit: number;
  profitDeltaPct: number;
  currentTrips: number;
  previousTrips: number;
  currentLoads: number;
  previousLoads: number;
}

export interface TvTrendPoint {
  label: string;
  currentProfit: number;
  previousProfit: number;
  currentLoads: number;
  previousLoads: number;
  currentTrips: number;
  previousTrips: number;
}

export interface TvBoardData {
  period: 'daily' | 'weekly' | 'monthly' | 'yearly';
  terminalId: string;
  terminalName: string;
  terminals: Array<{ id: string; name: string; code: string }>;
  generatedAt: string;
  labels: { current: string; previous: string };
  hero: {
    profit: number;
    previousProfit: number;
    profitDeltaPct: number;
    trips: number;
    previousTrips: number;
    tripsDeltaPct: number;
    seatsMoved: number;
    previousSeatsMoved: number;
    loadsDeltaPct: number;
    activeQueueCount: number;
    totalCapacity: number;
    utilizationPct: number;
    compliancePct: number;
    violations: number;
  };
  horizonComparisons: TvHorizonComparison[];
  comparisonTrend: TvTrendPoint[];
  terminalStatuses: TvTerminalStatus[];
  fleetLoads: Array<{ type: string; trips: number; seats: number; revenue: number }>;
  routeLoads: Array<{ route: string; trips: number; seats: number; revenue: number }>;
}
