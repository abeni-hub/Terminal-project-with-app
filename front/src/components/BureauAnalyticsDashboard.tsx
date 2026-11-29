'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/src/services/api';
import type {
  BureauAnalyticsData,
  BureauActivityItem,
  BureauCameraFeedItem,
  BureauRecentViolationItem,
  TerminalBreakdownItem,
} from '@/src/types/dashboard';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from '@/components/ui/dropdown-menu';
import { LoadingSkeleton, ErrorState } from '@/src/components/states';
import { VehicleHistoryModal } from '@/src/features/vehicles/components/VehicleHistoryModal';
import {
  Building2, TrendingUp, TrendingDown, DollarSign, Bus, Route as RouteIcon,
  AlertTriangle, Clock, CheckCircle2, SlidersHorizontal, Plus, Trash2,
  ArrowUp, ArrowDown, ArrowRight, Maximize2, Minimize2, Download, RefreshCw,
  BarChart3, LineChart as LineChartIcon, PieChart as PieChartIcon,
  Table as TableIcon, RotateCcw, Target, Users, ShieldCheck, Filter, X,
  Eye, EyeOff, Sparkles, Activity, Bell, Camera, ListOrdered, ShieldAlert,
  ChevronDown, MoreVertical,
} from 'lucide-react';
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';

const BI_COLORS = ['#10b981', '#0ea5e9', '#f59e0b', '#ef4444', '#8b5cf6', '#14b8a6'];

type ChartVariant = 'area' | 'bar' | 'line' | 'pie' | 'table';
type TerminalOption = BureauAnalyticsData['filters']['terminals'][number];
type RoutePerfItem = BureauAnalyticsData['routePerformance'][number];
type DispatcherPerfItem = BureauAnalyticsData['dispatcherLeaderboard'][number];
type ViolationMixItem = BureauAnalyticsData['violationsByType'][number];
type VehicleMixItem = BureauAnalyticsData['vehicleTypeBreakdown'][number];

type WidgetId =
  | 'kpi_summary'
  | 'custom_kpis'
  | 'terminal_overview'
  | 'arrivals_dispatch'
  | 'compliance_violations_payments'
  | 'queue_and_cameras'
  | 'violations_and_activity'
  | 'profit_trend'
  | 'terminal_leaderboard'
  | 'route_performance'
  | 'peak_hours'
  | 'fleet_payment'
  | 'dispatcher_leaderboard';

interface WidgetConfig {
  id: WidgetId;
  title: string;
  description: string;
  visible: boolean;
  span: 'full' | 'half';
  chartType: ChartVariant;
  allowedTypes: ChartVariant[];
}

type CustomMetricKey =
  | 'profitToday'
  | 'profitWeek'
  | 'profitPeriod'
  | 'dispatchRevenue'
  | 'penaltyRevenue'
  | 'dispatchesToday'
  | 'dispatchesWeek'
  | 'dispatchesPeriod'
  | 'collectionRatePct'
  | 'complianceRatePct'
  | 'utilizationPct'
  | 'currentWaiting';

interface CustomKpiCard {
  id: string;
  title: string;
  terminalId: string; // 'SELECTED' | 'ALL' | specific terminalId
  metric: CustomMetricKey;
  target?: number;
  unit: string;
}

const DEFAULT_WIDGETS: WidgetConfig[] = [
  { id: 'kpi_summary', title: 'Executive KPI Strip', description: 'Assigned taxis, presence, waiting queue, dispatches, violations & exit revenue', visible: true, span: 'full', chartType: 'table', allowedTypes: ['table'] },
  { id: 'terminal_overview', title: 'Terminal Overview', description: 'Assigned, present, compliance, queue, dispatches & Watch/Normal state', visible: true, span: 'half', chartType: 'table', allowedTypes: ['table', 'bar'] },
  { id: 'arrivals_dispatch', title: 'Real-Time Arrivals & Dispatch', description: 'Check-ins vs departures over selected window', visible: true, span: 'half', chartType: 'bar', allowedTypes: ['bar', 'area', 'line'] },
  { id: 'compliance_violations_payments', title: 'Compliance Ring, Violation Summary & Exit Payments', description: 'Quarterly assignment compliance target (>=90%), violations summary & exit fees', visible: true, span: 'full', chartType: 'table', allowedTypes: ['table'] },
  { id: 'queue_and_cameras', title: 'Queue & Dispatch by Terminal + Entrance/Exit Cameras', description: 'Live bay load, wait time & entrance/exit ALPR camera status', visible: true, span: 'full', chartType: 'table', allowedTypes: ['table'] },
  { id: 'violations_and_activity', title: 'Recent Violations & Live Activity Feed', description: 'Latest compliance events (Service Allowed) & chronological terminal stream', visible: true, span: 'full', chartType: 'table', allowedTypes: ['table'] },
  { id: 'custom_kpis', title: 'Custom PowerBI KPI Pins', description: 'User-defined terminal targets & daily/weekly profit pins', visible: false, span: 'full', chartType: 'table', allowedTypes: ['table'] },
  { id: 'terminal_leaderboard', title: 'Terminal Profit Matrix (Daily & Weekly)', description: 'Daily vs weekly profit comparison (click any terminal to cross-filter)', visible: false, span: 'half', chartType: 'bar', allowedTypes: ['bar', 'table'] },
  { id: 'profit_trend', title: 'Profit & Revenue Trend', description: 'Dispatch fee profit vs violation penalty fines over time', visible: false, span: 'half', chartType: 'area', allowedTypes: ['area', 'bar', 'line'] },
  { id: 'route_performance', title: 'Route Corridor Profitability', description: 'Top origin-destination routes ranked by revenue & trips', visible: false, span: 'half', chartType: 'bar', allowedTypes: ['bar', 'table'] },
  { id: 'peak_hours', title: 'Peak Hours Operational Load', description: '24-hour check-ins vs dispatches profile', visible: false, span: 'half', chartType: 'area', allowedTypes: ['area', 'bar', 'line'] },
  { id: 'fleet_payment', title: 'Fleet Type & Payment Collection Mix', description: 'Revenue split by vehicle type and payment status', visible: false, span: 'half', chartType: 'pie', allowedTypes: ['pie', 'bar'] },
  { id: 'dispatcher_leaderboard', title: 'Top Dispatchers & Revenue Collectors', description: 'Dispatcher output and fees collected in selected window', visible: false, span: 'half', chartType: 'table', allowedTypes: ['table', 'bar'] },
];

const METRIC_LABELS: Record<CustomMetricKey, { label: string; unit: string }> = {
  profitToday: { label: 'Daily Profit (Today)', unit: 'ETB' },
  profitWeek: { label: 'Weekly Profit (7 Days)', unit: 'ETB' },
  profitPeriod: { label: 'Selected Period Profit', unit: 'ETB' },
  dispatchRevenue: { label: 'Dispatch Fee Revenue', unit: 'ETB' },
  penaltyRevenue: { label: 'Penalty Fines Revenue', unit: 'ETB' },
  dispatchesToday: { label: 'Dispatches Today', unit: 'Trips' },
  dispatchesWeek: { label: 'Dispatches This Week', unit: 'Trips' },
  dispatchesPeriod: { label: 'Selected Period Dispatches', unit: 'Trips' },
  collectionRatePct: { label: 'Payment Collection Rate', unit: '%' },
  complianceRatePct: { label: 'Terminal Compliance Rate', unit: '%' },
  utilizationPct: { label: 'Bay Capacity Utilization', unit: '%' },
  currentWaiting: { label: 'Live Vehicles Waiting', unit: 'Vehicles' },
};

const STORAGE_WIDGETS_KEY = 'aato_bureau_bi_widgets_v3';
const STORAGE_KPIS_KEY = 'aato_bureau_bi_custom_kpis_v1';

const fmtMoney = (n: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n || 0);

export function BureauAnalyticsDashboard({
  legacyFeedSection,
}: {
  legacyFeedSection?: React.ReactNode;
}) {
  // Executive Slicer State
  const [terminalId, setTerminalId] = useState<string>('ALL');
  const [period, setPeriod] = useState<'today' | 'weekly' | 'monthly' | 'quarterly' | 'custom'>('today');
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [vehicleType, setVehicleType] = useState<string>('ALL');
  const [paymentStatus, setPaymentStatus] = useState<string>('ALL');
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [showOpsFeeds, setShowOpsFeeds] = useState<boolean>(false);
  const [clockText, setClockText] = useState<string>('');

  // Layout & Modal State
  const [widgets, setWidgets] = useState<WidgetConfig[]>(DEFAULT_WIDGETS);
  const [customKpis, setCustomKpis] = useState<CustomKpiCard[]>([]);
  const [editMode, setEditMode] = useState<boolean>(false);
  const [customizeOpen, setCustomizeOpen] = useState<boolean>(false);
  const [kpiModalOpen, setKpiModalOpen] = useState<boolean>(false);
  const [alertsOpen, setAlertsOpen] = useState<boolean>(false);
  const [detailTerminal, setDetailTerminal] = useState<TerminalBreakdownItem | null>(null);
  const [selectedPlate, setSelectedPlate] = useState<string | null>(null);

  // New Custom KPI Form State
  const [newKpiTitle, setNewKpiTitle] = useState('');
  const [newKpiTerminal, setNewKpiTerminal] = useState('SELECTED');
  const [newKpiMetric, setNewKpiMetric] = useState<CustomMetricKey>('profitToday');
  const [newKpiTarget, setNewKpiTarget] = useState('10000');

  // Live Clock Tick
  useEffect(() => {
    const tick = () => setClockText(new Date().toLocaleTimeString('en-US', { hour12: true, hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  // Hydrate saved PowerBI layout & custom KPI pins
  useEffect(() => {
    try {
      const savedWidgets = localStorage.getItem(STORAGE_WIDGETS_KEY);
      if (savedWidgets) {
        const parsed: WidgetConfig[] = JSON.parse(savedWidgets);
        const byId = new Map(parsed.map((w: WidgetConfig) => [w.id, w]));
        const merged = DEFAULT_WIDGETS.map((dw) => (byId.has(dw.id) ? { ...dw, ...byId.get(dw.id)! } : dw));
        const ordered = parsed
          .map((pw: WidgetConfig) => merged.find((m) => m.id === pw.id))
          .filter(Boolean) as WidgetConfig[];
        for (const m of merged) {
          if (!ordered.some((o) => o.id === m.id)) ordered.push(m);
        }
        setWidgets(ordered);
      }

      const savedKpis = localStorage.getItem(STORAGE_KPIS_KEY);
      if (savedKpis) {
        setCustomKpis(JSON.parse(savedKpis));
      } else {
        setCustomKpis([
          { id: 'kpi-default-1', title: 'Selected Scope: Daily Profit', terminalId: 'SELECTED', metric: 'profitToday', target: 15000, unit: 'ETB' },
          { id: 'kpi-default-2', title: 'Selected Scope: Weekly Profit', terminalId: 'SELECTED', metric: 'profitWeek', target: 85000, unit: 'ETB' },
          { id: 'kpi-default-3', title: 'Bureau Collection Rate', terminalId: 'ALL', metric: 'collectionRatePct', target: 95, unit: '%' },
        ]);
      }
    } catch {
      // ignore storage read errors
    }
  }, []);

  const persistWidgets = (next: WidgetConfig[]) => {
    setWidgets(next);
    try {
      localStorage.setItem(STORAGE_WIDGETS_KEY, JSON.stringify(next));
    } catch {}
  };

  const persistKpis = (next: CustomKpiCard[]) => {
    setCustomKpis(next);
    try {
      localStorage.setItem(STORAGE_KPIS_KEY, JSON.stringify(next));
    } catch {}
  };

  const { data: rawData, isLoading, isError, refetch, isFetching } = useQuery<BureauAnalyticsData>({
    queryKey: ['bureau-analytics', { terminalId, period, startDate, endDate, vehicleType, paymentStatus }],
    queryFn: () =>
      api.dashboard.getAnalytics({
        terminalId,
        period,
        ...(period === 'custom' ? { startDate, endDate } : {}),
        vehicleType,
        paymentStatus,
      }),
    refetchInterval: autoRefresh ? 15000 : false,
  });
  const data = rawData as BureauAnalyticsData | undefined;

  // Widget Layout Mutators
  const toggleWidgetVisibility = (id: WidgetId) => {
    persistWidgets(widgets.map((w: WidgetConfig) => (w.id === id ? { ...w, visible: !w.visible } : w)));
  };

  const changeWidgetChartType = (id: WidgetId, chartType: ChartVariant) => {
    persistWidgets(widgets.map((w: WidgetConfig) => (w.id === id ? { ...w, chartType } : w)));
  };

  const toggleWidgetSpan = (id: WidgetId) => {
    persistWidgets(widgets.map((w: WidgetConfig) => (w.id === id ? { ...w, span: w.span === 'full' ? 'half' : 'full' } : w)));
  };

  const moveWidget = (id: WidgetId, dir: -1 | 1) => {
    const idx = widgets.findIndex((w: WidgetConfig) => w.id === id);
    if (idx < 0) return;
    const target = idx + dir;
    if (target < 0 || target >= widgets.length) return;
    const copy = [...widgets];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    persistWidgets(copy);
  };

  const resetLayout = () => persistWidgets(DEFAULT_WIDGETS);

  const resetSlicers = () => {
    setTerminalId('ALL');
    setPeriod('today');
    setVehicleType('ALL');
    setPaymentStatus('ALL');
  };

  // Add Custom PowerBI KPI Card
  const handleAddCustomKpi = (e: React.FormEvent) => {
    e.preventDefault();
    const meta = METRIC_LABELS[newKpiMetric];
    const termName =
      newKpiTerminal === 'ALL'
        ? 'All Terminals'
        : newKpiTerminal === 'SELECTED'
        ? data?.filters.terminalName || 'Selected'
        : data?.filters.terminals.find((t: TerminalOption) => t.id === newKpiTerminal)?.name || 'Terminal';

    const card: CustomKpiCard = {
      id: `kpi-${Date.now()}`,
      title: newKpiTitle.trim() || `${termName} • ${meta.label}`,
      terminalId: newKpiTerminal,
      metric: newKpiMetric,
      target: newKpiTarget ? parseFloat(newKpiTarget) : undefined,
      unit: meta.unit,
    };
    persistKpis([...customKpis, card]);
    persistWidgets(widgets.map((w: WidgetConfig) => (w.id === 'custom_kpis' ? { ...w, visible: true } : w)));
    setNewKpiTitle('');
    setKpiModalOpen(false);
  };

  const handlePinTerminalKpi = (term: TerminalBreakdownItem) => {
    const newCard: CustomKpiCard = {
      id: `kpi-${term.terminalId}-${Date.now()}`,
      title: `${term.terminalName} • Weekly Profit`,
      terminalId: term.terminalId,
      metric: 'profitWeek',
      target: Math.max(5000, Math.ceil((term.profitWeek || 10000) * 1.2)),
      unit: 'ETB',
    };
    persistKpis([...customKpis, newCard]);
    persistWidgets(widgets.map((w: WidgetConfig) => (w.id === 'custom_kpis' ? { ...w, visible: true } : w)));
  };

  const removeCustomKpi = (id: string) => {
    persistKpis(customKpis.filter((k: CustomKpiCard) => k.id !== id));
  };

  const computeCustomKpiValue = (card: CustomKpiCard): { value: number; subtitle: string } => {
    if (!data) return { value: 0, subtitle: '' };

    const resolveFromItems = (items: TerminalBreakdownItem[], metric: CustomMetricKey): number => {
      if (items.length === 0) return 0;
      if (metric === 'collectionRatePct' || metric === 'complianceRatePct' || metric === 'utilizationPct') {
        const avg = items.reduce((s: number, i: TerminalBreakdownItem) => s + (i[metric] || 0), 0) / items.length;
        return Number(avg.toFixed(1));
      }
      return Number(items.reduce((s: number, i: TerminalBreakdownItem) => s + (i[metric] || 0), 0).toFixed(2));
    };

    if (card.terminalId === 'ALL') {
      return {
        value: resolveFromItems(data.terminalBreakdown, card.metric),
        subtitle: 'Bureau-Wide (All Terminals)',
      };
    }

    if (card.terminalId === 'SELECTED') {
      if (terminalId === 'ALL') {
        return {
          value: resolveFromItems(data.terminalBreakdown, card.metric),
          subtitle: 'All Terminals (Slicer)',
        };
      }
      const match = data.terminalBreakdown.find((t: TerminalBreakdownItem) => t.terminalId === terminalId);
      return {
        value: match ? match[card.metric] : 0,
        subtitle: match?.terminalName || data.filters.terminalName,
      };
    }

    const specific = data.terminalBreakdown.find((t: TerminalBreakdownItem) => t.terminalId === card.terminalId);
    return {
      value: specific ? specific[card.metric] : 0,
      subtitle: specific?.terminalName || 'Terminal',
    };
  };

  const handleExportCsv = () => {
    if (!data) return;
    const headers = [
      'Terminal Name', 'Code', 'State', 'Assigned', 'Present', 'Compliance %',
      'Queue', 'Dispatches Period', 'Violations', 'Profit Today (ETB)',
      'Profit Weekly (ETB)', 'Profit Period (ETB)', 'Collection Rate %', 'Avg Wait Min',
    ];
    const rows = data.terminalBreakdown.map((t: TerminalBreakdownItem) => [
      `"${t.terminalName}"`, t.code, t.operationalState || 'Normal',
      t.assignedVehicles ?? 0, t.presentVehicles ?? 0, t.complianceRatePct,
      t.currentWaiting, t.dispatchesPeriod, t.violationsCount,
      t.profitToday, t.profitWeek, t.profitPeriod, t.collectionRatePct, t.avgWaitMinutes ?? 0,
    ]);
    const csvContent = [headers.join(','), ...rows.map((r: (string | number)[]) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `taxi_terminal_dashboard_${period}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderChartSwitcher = (w: WidgetConfig) => {
    if (w.allowedTypes.length <= 1) return null;
    const iconFor = (t: ChartVariant) => {
      if (t === 'area') return <TrendingUp className="h-3.5 w-3.5" />;
      if (t === 'bar') return <BarChart3 className="h-3.5 w-3.5" />;
      if (t === 'line') return <LineChartIcon className="h-3.5 w-3.5" />;
      if (t === 'pie') return <PieChartIcon className="h-3.5 w-3.5" />;
      return <TableIcon className="h-3.5 w-3.5" />;
    };
    return (
      <div className="flex items-center rounded-md border border-border bg-muted/50 p-0.5">
        {w.allowedTypes.map((t: ChartVariant) => (
          <button
            key={t}
            type="button"
            onClick={() => changeWidgetChartType(w.id, t)}
            title={`Switch to ${t.toUpperCase()} view`}
            className={`px-1.5 py-1 rounded text-xs transition-colors ${
              w.chartType === t
                ? 'bg-background text-primary shadow-sm font-semibold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {iconFor(t)}
          </button>
        ))}
      </div>
    );
  };

  const renderEditControls = (w: WidgetConfig, idx: number) => {
    if (!editMode) return null;
    return (
      <div className="flex items-center gap-1 ml-2 border-l border-border pl-2">
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => moveWidget(w.id, -1)} disabled={idx === 0} title="Move Up">
          <ArrowUp className="h-3.5 w-3.5" />
        </Button>
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => moveWidget(w.id, 1)} disabled={idx === widgets.length - 1} title="Move Down">
          <ArrowDown className="h-3.5 w-3.5" />
        </Button>
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => toggleWidgetSpan(w.id)} title={w.span === 'full' ? 'Half Width' : 'Full Width'}>
          {w.span === 'full' ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
        </Button>
        <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={() => toggleWidgetVisibility(w.id)} title="Hide Visual">
          <EyeOff className="h-3.5 w-3.5" />
        </Button>
      </div>
    );
  };

  const activeTerminalObj = useMemo(
    () => data?.terminalBreakdown.find((t: TerminalBreakdownItem) => t.terminalId === terminalId),
    [data, terminalId]
  );

  if (isLoading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_: unknown, i: number) => (
            <LoadingSkeleton key={i} rows={1} />
          ))}
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return <ErrorState message="Failed to load Taxi Terminal Dashboard." onRetry={refetch} />;
  }

  const visibleWidgets = widgets.filter((w: WidgetConfig) => w.visible);
  const s = data.summary;
  const alertsTotal = s.alertsCount ?? s.openViolationsCount + (s.camerasOffline || 0);
  const recentViolations = data.recentViolations || [];
  const cameras = data.cameras || [];
  const recentActivity = data.recentActivity || [];

  const renderStatePill = (state?: string) => {
    const isNormal = state !== 'Watch';
    return (
      <Badge
        variant="outline"
        className={`text-[10px] font-semibold ${
          isNormal
            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
            : 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
        }`}
      >
        ● {isNormal ? 'Normal' : 'Watch'}
      </Badge>
    );
  };

  return (
    <div className="space-y-4">
      {/* Compact Executive Command Header (Clean Dropdowns, Zero Side-by-Side Clutter) */}
      <div className="rounded-xl border border-slate-800/80 bg-gradient-to-r from-[#071321] via-[#0d2038] to-[#102744] text-slate-100 px-4 py-3 shadow-lg">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-amber-400 shrink-0">
              <Bus className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-white">Taxi Terminal Dashboard</h1>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  LIVE
                </span>
                <span className="text-xs font-mono text-slate-300/80">{clockText || '--:--:--'}</span>
              </div>
              <p className="text-[11px] text-slate-300/75">
                City Transport Authority · {data.filters.terminalName}
                {(vehicleType !== 'ALL' || paymentStatus !== 'ALL') &&
                  ` · ${[vehicleType !== 'ALL' ? vehicleType : null, paymentStatus !== 'ALL' ? paymentStatus : null].filter(Boolean).join(' / ')}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Terminal Selector Dropdown */}
            <Select value={terminalId} onValueChange={setTerminalId}>
              <SelectTrigger className="h-8 w-[195px] text-xs bg-[#10243b] border-slate-700 text-slate-100">
                <div className="flex items-center gap-1.5 truncate">
                  <Building2 className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                  <SelectValue placeholder="All Terminals" />
                </div>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Terminals ({data.filters.terminals.length})</SelectItem>
                {data.terminalBreakdown.map((t: TerminalBreakdownItem) => (
                  <SelectItem key={t.terminalId} value={t.terminalId}>
                    {t.terminalName} · {fmtMoney(t.profitToday)} ETB
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Period Selector Dropdown */}
            <Select value={period} onValueChange={(v: string) => setPeriod(v as any)}>
              <SelectTrigger className="h-8 w-[145px] text-xs bg-[#10243b] border-slate-700 text-slate-100">
                <SelectValue placeholder="Period" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="today">Today</SelectItem>
                <SelectItem value="weekly">Last 7 Days</SelectItem>
                <SelectItem value="monthly">Last 30 Days</SelectItem>
                <SelectItem value="quarterly">Current Quarter</SelectItem>
                <SelectItem value="custom">Custom Dates</SelectItem>
              </SelectContent>
            </Select>

            {/* Secondary Filters Dropdown (Vehicle Type & Payment Status) */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className={`h-8 text-xs bg-[#10243b] border-slate-700 text-slate-100 hover:bg-[#18375a] ${
                    vehicleType !== 'ALL' || paymentStatus !== 'ALL' ? 'border-sky-400 text-sky-300' : ''
                  }`}
                >
                  <Filter className="mr-1.5 h-3.5 w-3.5 text-sky-400" />
                  Filters
                  {(vehicleType !== 'ALL' || paymentStatus !== 'ALL') && (
                    <span className="ml-1.5 px-1 rounded bg-sky-500/20 text-sky-300 text-[10px]">Active</span>
                  )}
                  <ChevronDown className="ml-1 h-3 w-3 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel className="text-xs">Vehicle Type</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={vehicleType} onValueChange={setVehicleType}>
                  {['ALL', 'BUS', 'MINIBUS', 'COASTER', 'TRUCK'].map((vt: string) => (
                    <DropdownMenuRadioItem key={vt} value={vt} className="text-xs">
                      {vt === 'ALL' ? 'All Vehicle Types' : vt}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs">Payment Status</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={paymentStatus} onValueChange={setPaymentStatus}>
                  <DropdownMenuRadioItem value="ALL" className="text-xs">All Payments</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="PAID" className="text-xs">PAID Only</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="PENDING" className="text-xs">PENDING Only</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
                {(terminalId !== 'ALL' || period !== 'today' || vehicleType !== 'ALL' || paymentStatus !== 'ALL') && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={resetSlicers} className="text-xs text-rose-500 cursor-pointer">
                      <RotateCcw className="mr-2 h-3.5 w-3.5" /> Reset All Filters
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Alerts Modal Trigger */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAlertsOpen(true)}
              className="h-8 text-xs bg-[#10243b] border-slate-700 text-slate-100 hover:bg-[#18375a]"
            >
              <Bell className="mr-1.5 h-3.5 w-3.5 text-amber-400" />
              Alerts
              <span className={`ml-1.5 px-1.5 py-0.2 rounded text-[10px] font-bold ${alertsTotal > 0 ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
                {alertsTotal}
              </span>
            </Button>

            {/* Refresh */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              className="h-8 text-xs bg-[#10243b] border-slate-700 text-slate-100 hover:bg-[#18375a]"
            >
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
              Refresh
            </Button>

            {/* Compact PowerBI & Tools Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs bg-[#10243b] border-slate-700 text-slate-100 hover:bg-[#18375a]"
                >
                  <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5 text-emerald-400" />
                  Tools
                  <ChevronDown className="ml-1 h-3 w-3 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="text-xs">Dashboard Tools</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => setKpiModalOpen(true)} className="text-xs cursor-pointer">
                  <Plus className="mr-2 h-3.5 w-3.5 text-emerald-500" /> Add Custom KPI Card
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setCustomizeOpen(true)} className="text-xs cursor-pointer">
                  <Sparkles className="mr-2 h-3.5 w-3.5 text-amber-500" /> Visuals & Panels ({visibleWidgets.length}/{widgets.length})
                </DropdownMenuItem>
                <DropdownMenuCheckboxItem
                  checked={editMode}
                  onCheckedChange={(checked: boolean) => setEditMode(Boolean(checked))}
                  className="text-xs cursor-pointer"
                >
                  Edit Panel Layout
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={autoRefresh}
                  onCheckedChange={(checked: boolean) => setAutoRefresh(Boolean(checked))}
                  className="text-xs cursor-pointer"
                >
                  Auto-Refresh Every 15s
                </DropdownMenuCheckboxItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleExportCsv} className="text-xs cursor-pointer">
                  <Download className="mr-2 h-3.5 w-3.5 text-sky-500" /> Export Terminal CSV
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {period === 'custom' && (
          <div className="mt-2.5 pt-2.5 border-t border-slate-800 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-300">Custom Range:</span>
            <Input type="date" value={startDate} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setStartDate(e.target.value)} className="h-7 w-36 text-xs bg-[#10243b] border-slate-700 text-slate-100" />
            <span className="text-slate-400">to</span>
            <Input type="date" value={endDate} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEndDate(e.target.value)} className="h-7 w-36 text-xs bg-[#10243b] border-slate-700 text-slate-100" />
          </div>
        )}
      </div>

      {/* Selected Terminal Spotlight Banner */}
      {activeTerminalObj && (
        <Card className="border-emerald-500/30 bg-emerald-500/5">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <Building2 className="h-5 w-5 text-emerald-600" />
                <span className="font-bold text-base">{activeTerminalObj.terminalName} Spotlight</span>
                <Badge variant="outline" className="font-mono text-xs">{activeTerminalObj.code}</Badge>
                {renderStatePill(activeTerminalObj.operationalState)}
                <Badge className="bg-emerald-600 text-white text-[10px]">{activeTerminalObj.shareOfProfitPct}% of Bureau Profit</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Today Profit: <strong className="text-foreground">{fmtMoney(activeTerminalObj.profitToday)} ETB</strong> ({activeTerminalObj.dispatchesToday} trips) •{' '}
                Weekly Profit: <strong className="text-foreground">{fmtMoney(activeTerminalObj.profitWeek)} ETB</strong> ({activeTerminalObj.dispatchesWeek} trips) •{' '}
                Assigned/Present: <strong className="text-foreground">{activeTerminalObj.assignedVehicles ?? 0} / {activeTerminalObj.presentVehicles ?? 0}</strong> •{' '}
                Waiting Queue: <strong className="text-foreground">{activeTerminalObj.currentWaiting}/{activeTerminalObj.capacity} bays ({activeTerminalObj.utilizationPct}%)</strong>
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button size="sm" variant="outline" className="text-xs" onClick={() => setDetailTerminal(activeTerminalObj)}>
                Terminal Summary
              </Button>
              <Button size="sm" variant="outline" className="text-xs" onClick={() => handlePinTerminalKpi(activeTerminalObj)}>
                <Target className="mr-1.5 h-3.5 w-3.5 text-emerald-600" /> Pin Weekly KPI
              </Button>
              <Button size="sm" variant="ghost" className="text-xs" onClick={() => setTerminalId('ALL')}>
                <X className="mr-1 h-3.5 w-3.5" /> Clear Focus
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Dynamic Refactored Dashboard Grid */}
      <div className="grid gap-4 lg:grid-cols-2">
        {visibleWidgets.map((w: WidgetConfig, idx: number) => {
          const spanClass = w.span === 'full' ? 'lg:col-span-2' : 'lg:col-span-1';

          // 1. 6 EXECUTIVE KPI CARDS (Client Prototype Design + Live DB Data)
          if (w.id === 'kpi_summary') {
            return (
              <div key={w.id} className={`${spanClass} space-y-2`}>
                {editMode && (
                  <div className="flex items-center justify-between px-2 py-1 rounded bg-muted/60 border border-border text-xs">
                    <span className="font-semibold">{w.title}</span>
                    {renderEditControls(w, idx)}
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                  <Card className="border-sky-500/25">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Assigned Taxis</span>
                        <Bus className="h-4 w-4 text-sky-500" />
                      </div>
                      <div className="text-2xl font-bold mt-1.5 text-sky-500">
                        {fmtMoney(s.assignedTaxisCount ?? 0)}
                      </div>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        Active route allocations
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border-emerald-500/25">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Taxis Present</span>
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      </div>
                      <div className="text-2xl font-bold mt-1.5 text-emerald-500">
                        {fmtMoney(s.presentTaxisCount ?? 0)}
                      </div>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        Confirmed terminal presence
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border-amber-500/25">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Queue Waiting</span>
                        <Clock className="h-4 w-4 text-amber-500" />
                      </div>
                      <div className="text-2xl font-bold mt-1.5 text-amber-500">
                        {s.activeQueueCount}
                      </div>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        Waiting dispatch ({s.utilizationPct}% cap)
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border-sky-500/25">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>{period === 'today' ? 'Dispatched Today' : 'Period Dispatches'}</span>
                        <Activity className="h-4 w-4 text-sky-500" />
                      </div>
                      <div className="text-2xl font-bold mt-1.5 text-sky-500">
                        {fmtMoney(s.totalDispatches)}
                      </div>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        Today: <strong>{s.todayDispatchesCount ?? s.totalDispatches}</strong> • Turnaround {s.avgTurnaroundMinutes}m
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border-rose-500/25">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Violations ({period === 'today' ? 'Today' : 'Period'})</span>
                        <AlertTriangle className="h-4 w-4 text-rose-500" />
                      </div>
                      <div className="text-2xl font-bold mt-1.5 text-rose-500">
                        {s.violationsCount}
                      </div>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        Service remains allowed
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border-emerald-500/25">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>{period === 'today' ? "Today's Revenue" : 'Total Profit'}</span>
                        <DollarSign className="h-4 w-4 text-emerald-500" />
                      </div>
                      <div className="text-xl font-bold mt-1.5 text-emerald-500">
                        {fmtMoney(s.totalProfit)} ETB
                      </div>
                      <div className="flex items-center gap-1 mt-1 text-[11px]">
                        {s.growthVsPreviousPct >= 0 ? (
                          <span className="text-emerald-500 flex items-center font-medium">
                            <TrendingUp className="h-3 w-3 mr-0.5" /> +{s.growthVsPreviousPct}%
                          </span>
                        ) : (
                          <span className="text-rose-500 flex items-center font-medium">
                            <TrendingDown className="h-3 w-3 mr-0.5" /> {s.growthVsPreviousPct}%
                          </span>
                        )}
                        <span className="text-muted-foreground">Paid {s.collectionRatePct}%</span>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </div>
            );
          }

          // 2. CUSTOM POWERBI KPI PINS
          if (w.id === 'custom_kpis') {
            if (customKpis.length === 0 && !editMode) return null;
            return (
              <div key={w.id} className={`${spanClass} space-y-2`}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Target className="h-3.5 w-3.5 text-primary" /> Custom Bureau Metrics & Targets
                  </span>
                  <div className="flex items-center">
                    <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setKpiModalOpen(true)}>
                      <Plus className="mr-1 h-3 w-3" /> New KPI Card
                    </Button>
                    {renderEditControls(w, idx)}
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {customKpis.map((card: CustomKpiCard) => {
                    const { value, subtitle } = computeCustomKpiValue(card);
                    const pct = card.target && card.target > 0 ? Math.min(100, Math.round((value / card.target) * 100)) : null;
                    return (
                      <Card key={card.id} className="relative group border-border/80">
                        <CardContent className="p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-xs font-medium text-muted-foreground">{card.title}</p>
                              <p className="text-[11px] text-primary/80 font-medium">{subtitle}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeCustomKpi(card.id)}
                              className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive"
                              title="Remove KPI Card"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="text-xl font-bold mt-2">
                            {card.unit === 'ETB' ? `${fmtMoney(value)} ETB` : card.unit === '%' ? `${value}%` : `${value} ${card.unit}`}
                          </div>
                          {pct !== null && (
                            <div className="mt-2.5 space-y-1">
                              <div className="flex justify-between text-[10px] text-muted-foreground">
                                <span>Target: {card.unit === 'ETB' ? `${fmtMoney(card.target!)} ETB` : `${card.target}${card.unit}`}</span>
                                <span className="font-semibold text-foreground">{pct}%</span>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${pct >= 80 ? 'bg-emerald-500' : pct >= 40 ? 'bg-amber-500' : 'bg-sky-500'}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            );
          }

          // 3. TERMINAL OVERVIEW TABLE (Prototype Table + Interactive Drill-Down)
          if (w.id === 'terminal_overview') {
            return (
              <Card key={w.id} className={spanClass}>
                <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-border/60">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-sky-500" /> {w.title}
                    </CardTitle>
                    <CardDescription className="text-xs">{w.description}</CardDescription>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {renderChartSwitcher(w)}
                    <Button variant="outline" size="sm" className="h-7 text-xs" asChild>
                      <Link href="/terminals">View details <ArrowRight className="ml-1 h-3 w-3" /></Link>
                    </Button>
                    {renderEditControls(w, idx)}
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  {data.terminalBreakdown.length === 0 ? (
                    <p className="py-10 text-center text-sm text-muted-foreground">No terminal records found.</p>
                  ) : w.chartType === 'bar' ? (
                    <div className="p-4">
                      <ResponsiveContainer width="100%" height={260}>
                        <BarChart data={data.terminalBreakdown}>
                          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                          <XAxis dataKey="terminalName" fontSize={11} stroke="hsl(var(--muted-foreground))" />
                          <YAxis fontSize={11} stroke="hsl(var(--muted-foreground))" />
                          <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
                          <Legend wrapperStyle={{ fontSize: 12 }} />
                          <Bar dataKey="dispatchesPeriod" name="Dispatches" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="currentWaiting" name="Queue" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="text-xs">Terminal</TableHead>
                            <TableHead className="text-right text-xs">Assigned</TableHead>
                            <TableHead className="text-right text-xs">Present</TableHead>
                            <TableHead className="text-right text-xs">Compliance</TableHead>
                            <TableHead className="text-right text-xs">Queue</TableHead>
                            <TableHead className="text-right text-xs">Dispatch</TableHead>
                            <TableHead className="text-right text-xs">Viol.</TableHead>
                            <TableHead className="text-right text-xs">Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {data.terminalBreakdown.map((t: TerminalBreakdownItem) => {
                            const selected = terminalId === t.terminalId;
                            return (
                              <TableRow
                                key={t.terminalId}
                                className={`text-xs transition-colors ${selected ? 'bg-emerald-500/10' : 'hover:bg-muted/40'}`}
                              >
                                <TableCell>
                                  <button
                                    type="button"
                                    onClick={() => setDetailTerminal(t)}
                                    className="font-semibold text-sky-600 dark:text-sky-400 hover:underline text-left block"
                                  >
                                    {t.terminalName}
                                  </button>
                                  <span className="text-[10px] text-muted-foreground font-mono">
                                    Today: {fmtMoney(t.profitToday)} ETB
                                  </span>
                                </TableCell>
                                <TableCell className="text-right font-mono">{t.assignedVehicles ?? 0}</TableCell>
                                <TableCell className="text-right font-mono">{t.presentVehicles ?? 0}</TableCell>
                                <TableCell className="text-right font-mono text-emerald-600 dark:text-emerald-400 font-semibold">{t.complianceRatePct}%</TableCell>
                                <TableCell className="text-right font-mono">{t.currentWaiting}</TableCell>
                                <TableCell className="text-right font-mono font-semibold">{t.dispatchesPeriod}</TableCell>
                                <TableCell className="text-right font-mono text-rose-500 font-semibold">{t.violationsCount}</TableCell>
                                <TableCell className="text-right">{renderStatePill(t.operationalState)}</TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          }

          // 4. REAL-TIME ARRIVALS & DISPATCH (Dual Blue/Green Gradient Bar Chart from Prototype)
          if (w.id === 'arrivals_dispatch') {
            return (
              <Card key={w.id} className={spanClass}>
                <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-border/60">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <TrendingUp className="h-4 w-4 text-sky-500" /> {w.title}
                    </CardTitle>
                    <CardDescription className="text-xs">{w.description}</CardDescription>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="hidden sm:flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[#37a8f8]" /> Arrivals
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[#22c777]" /> Dispatch
                      </span>
                    </div>
                    {renderChartSwitcher(w)}
                    {renderEditControls(w, idx)}
                  </div>
                </CardHeader>
                <CardContent className="pt-4">
                  <ResponsiveContainer width="100%" height={265}>
                    {w.chartType === 'area' ? (
                      <AreaChart data={data.timeSeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                        <XAxis dataKey="label" fontSize={11} stroke="hsl(var(--muted-foreground))" />
                        <YAxis fontSize={11} stroke="hsl(var(--muted-foreground))" allowDecimals={false} />
                        <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
                        <Area type="monotone" dataKey="checkIns" name="Arrivals" stroke="#37a8f8" fill="#37a8f8" fillOpacity={0.22} strokeWidth={2} />
                        <Area type="monotone" dataKey="dispatches" name="Dispatch" stroke="#22c777" fill="#22c777" fillOpacity={0.22} strokeWidth={2} />
                      </AreaChart>
                    ) : w.chartType === 'line' ? (
                      <LineChart data={data.timeSeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                        <XAxis dataKey="label" fontSize={11} stroke="hsl(var(--muted-foreground))" />
                        <YAxis fontSize={11} stroke="hsl(var(--muted-foreground))" allowDecimals={false} />
                        <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
                        <Line type="monotone" dataKey="checkIns" name="Arrivals" stroke="#37a8f8" strokeWidth={2.5} dot={{ r: 3 }} />
                        <Line type="monotone" dataKey="dispatches" name="Dispatch" stroke="#22c777" strokeWidth={2.5} dot={{ r: 3 }} />
                      </LineChart>
                    ) : (
                      <BarChart data={data.timeSeries} barGap={3} barCategoryGap="20%">
                        <defs>
                          <linearGradient id="arrivalsBarGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#36aaff" />
                            <stop offset="100%" stopColor="#1675ba" />
                          </linearGradient>
                          <linearGradient id="dispatchBarGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#23cf7b" />
                            <stop offset="100%" stopColor="#0d8258" />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} opacity={0.4} />
                        <XAxis dataKey="label" fontSize={10} stroke="hsl(var(--muted-foreground))" tickLine={false} interval={period === 'today' ? 2 : 'preserveStartEnd'} />
                        <YAxis fontSize={11} stroke="hsl(var(--muted-foreground))" tickLine={false} axisLine={false} allowDecimals={false} />
                        <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
                        <Bar dataKey="checkIns" name="Arrivals" fill="url(#arrivalsBarGrad)" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="dispatches" name="Dispatch" fill="url(#dispatchBarGrad)" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            );
          }

          // 5. 3-CARD EXECUTIVE ROW: Compliance Ring + Violation Summary + Exit Payments
          if (w.id === 'compliance_violations_payments') {
            const compPct = Math.max(0, Math.min(100, s.complianceRatePct || 0));
            const onTrack = compPct >= 90;
            return (
              <div key={w.id} className={`${spanClass} space-y-2`}>
                {editMode && (
                  <div className="flex items-center justify-between px-2 py-1 rounded bg-muted/60 border border-border text-xs">
                    <span className="font-semibold">{w.title}</span>
                    {renderEditControls(w, idx)}
                  </div>
                )}
                <div className="grid gap-4 lg:grid-cols-3">
                  {/* Card 1: Quarterly Assignment Compliance Ring */}
                  <Card>
                    <CardHeader className="pb-3 border-b border-border/60 flex flex-row items-center justify-between">
                      <CardTitle className="text-sm font-bold flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-emerald-500" /> Assignment Compliance
                      </CardTitle>
                      <Badge variant="outline" className="text-[10px]">Target ≥ 90%</Badge>
                    </CardHeader>
                    <CardContent className="p-5 flex items-center gap-5">
                      <div
                        className="relative h-28 w-28 shrink-0 rounded-full flex items-center justify-center shadow-inner"
                        style={{
                          background: `conic-gradient(${onTrack ? '#22c777' : '#f59e0b'} 0% ${compPct}%, hsl(var(--muted)) ${compPct}% 100%)`,
                        }}
                      >
                        <div className="h-[84px] w-[84px] rounded-full bg-card flex flex-col items-center justify-center border border-border">
                          <span className="text-xl font-extrabold">{compPct}%</span>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <div className={`text-xs font-semibold flex items-center gap-1.5 ${onTrack ? 'text-emerald-500' : 'text-amber-500'}`}>
                          <span className={`h-2 w-2 rounded-full ${onTrack ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                          {onTrack ? 'On track' : 'Needs attention'}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {s.totalDispatches} compliant dispatches vs {s.violationsCount} incidents in selected period.
                        </p>
                        <Button variant="outline" size="sm" className="h-7 text-xs" asChild>
                          <Link href="/rosters">Compliance details <ArrowRight className="ml-1 h-3 w-3" /></Link>
                        </Button>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Card 2: Violation Summary */}
                  <Card>
                    <CardHeader className="pb-3 border-b border-border/60 flex flex-row items-center justify-between">
                      <CardTitle className="text-sm font-bold flex items-center gap-2">
                        <ShieldAlert className="h-4 w-4 text-rose-500" /> Violation Summary
                      </CardTitle>
                      <Button variant="outline" size="sm" className="h-7 text-xs" asChild>
                        <Link href="/violations">View all <ArrowRight className="ml-1 h-3 w-3" /></Link>
                      </Button>
                    </CardHeader>
                    <CardContent className="p-5 flex items-start gap-5">
                      <div>
                        <div className="text-3xl font-extrabold text-rose-500">{s.violationsCount}</div>
                        <div className="text-[11px] text-muted-foreground mt-0.5">{s.openViolationsCount} open / active</div>
                        <Badge variant="outline" className="mt-2 text-[10px] border-emerald-500/40 text-emerald-600 dark:text-emerald-400">
                          Service Allowed
                        </Badge>
                      </div>
                      <div className="flex-1 space-y-1.5 text-xs">
                        {data.violationsByType.length === 0 ? (
                          <p className="text-muted-foreground">No violations recorded in selected scope.</p>
                        ) : (
                          data.violationsByType.slice(0, 4).map((v: ViolationMixItem) => (
                            <div key={v.type} className="flex items-center justify-between border-b border-border/50 pb-1 last:border-0">
                              <span className="text-muted-foreground truncate pr-2 capitalize">{v.type.replace(/_/g, ' ').toLowerCase()}</span>
                              <span className="font-mono font-bold">{v.count}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </CardContent>
                  </Card>

                  {/* Card 3: Exit Payments Summary */}
                  <Card>
                    <CardHeader className="pb-3 border-b border-border/60 flex flex-row items-center justify-between">
                      <CardTitle className="text-sm font-bold flex items-center gap-2">
                        <DollarSign className="h-4 w-4 text-sky-500" /> Exit Payments & Wallet
                      </CardTitle>
                      <Button variant="outline" size="sm" className="h-7 text-xs" asChild>
                        <Link href="/dispatch-fees">Payment details <ArrowRight className="ml-1 h-3 w-3" /></Link>
                      </Button>
                    </CardHeader>
                    <CardContent className="p-5 space-y-2.5">
                      <div className="text-2xl font-extrabold text-sky-500">{fmtMoney(s.dispatchRevenue)} ETB</div>
                      <div className="text-xs text-muted-foreground">
                        Avg fee per exit: <strong className="text-foreground">{fmtMoney(s.avgFeePerDispatch)} ETB</strong> • Penalty Fines: <strong className="text-foreground">{fmtMoney(s.penaltyRevenue)} ETB</strong>
                      </div>
                      <div className="flex items-center justify-between text-xs pt-1">
                        <span className="text-emerald-500 font-semibold flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5" /> {s.collectionRatePct}% Paid Collection
                        </span>
                        {(s.pendingPaymentsCount ?? 0) > 0 && (
                          <Badge variant="outline" className="border-amber-500/40 text-amber-500 text-[10px]">
                            {s.pendingPaymentsCount} Pending
                          </Badge>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </div>
            );
          }

          // 6. QUEUE BY TERMINAL + ENTRANCE/EXIT CAMERAS
          if (w.id === 'queue_and_cameras') {
            return (
              <div key={w.id} className={`${spanClass} space-y-2`}>
                {editMode && (
                  <div className="flex items-center justify-between px-2 py-1 rounded bg-muted/60 border border-border text-xs">
                    <span className="font-semibold">{w.title}</span>
                    {renderEditControls(w, idx)}
                  </div>
                )}
                <div className="grid gap-4 lg:grid-cols-2">
                  {/* Queue & Dispatch by Terminal */}
                  <Card>
                    <CardHeader className="pb-3 border-b border-border/60 flex flex-row items-center justify-between">
                      <div>
                        <CardTitle className="text-base flex items-center gap-2">
                          <ListOrdered className="h-4 w-4 text-amber-500" /> Queue & Dispatch by Terminal
                        </CardTitle>
                        <CardDescription className="text-xs">Live waiting queue, loading bays & average wait minutes</CardDescription>
                      </div>
                      <Button variant="outline" size="sm" className="h-7 text-xs" asChild>
                        <Link href="/queue">Open queue <ArrowRight className="ml-1 h-3 w-3" /></Link>
                      </Button>
                    </CardHeader>
                    <CardContent className="p-0">
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="text-xs">Terminal</TableHead>
                              <TableHead className="text-right text-xs">Queue</TableHead>
                              <TableHead className="text-right text-xs">Loading</TableHead>
                              <TableHead className="text-right text-xs">Avg Wait</TableHead>
                              <TableHead className="text-right text-xs">State</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {data.terminalBreakdown.map((t: TerminalBreakdownItem) => (
                              <TableRow key={t.terminalId} className="text-xs">
                                <TableCell className="font-medium">{t.terminalName}</TableCell>
                                <TableCell className="text-right font-mono font-bold text-amber-500">{t.currentWaiting}</TableCell>
                                <TableCell className="text-right font-mono">{t.loadingCount ?? 0}</TableCell>
                                <TableCell className="text-right font-mono">{t.avgWaitMinutes ?? 0} min</TableCell>
                                <TableCell className="text-right">{renderStatePill(t.operationalState)}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Entrance & Exit Cameras */}
                  <Card>
                    <CardHeader className="pb-3 border-b border-border/60 flex flex-row items-center justify-between">
                      <div>
                        <CardTitle className="text-base flex items-center gap-2">
                          <Camera className="h-4 w-4 text-sky-500" /> Entrance & Exit Cameras
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Online: {s.camerasOnline ?? 0}/{s.camerasTotal ?? cameras.length} • ALPR Acceptance: {s.alprAcceptanceRate}%
                        </CardDescription>
                      </div>
                      <Button variant="outline" size="sm" className="h-7 text-xs" asChild>
                        <Link href="/cameras">Camera panel <ArrowRight className="ml-1 h-3 w-3" /></Link>
                      </Button>
                    </CardHeader>
                    <CardContent className="p-4">
                      {cameras.length === 0 ? (
                        <div className="grid grid-cols-2 gap-3">
                          <div className="h-28 rounded-lg bg-slate-900 border border-slate-800 flex flex-col justify-between p-3 text-slate-300 text-xs">
                            <span className="text-slate-400">Entrance Gate Monitor</span>
                            <span className="font-mono text-[11px] text-amber-400">No camera paired yet</span>
                          </div>
                          <div className="h-28 rounded-lg bg-slate-900 border border-slate-800 flex flex-col justify-between p-3 text-slate-300 text-xs">
                            <span className="text-slate-400">Exit Gate Monitor</span>
                            <span className="font-mono text-[11px] text-amber-400">No camera paired yet</span>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {cameras.slice(0, 4).map((cam: BureauCameraFeedItem) => {
                            const online = cam.status === 'ACTIVE';
                            return (
                              <Link
                                key={cam.id}
                                href={`/cameras/${cam.id}`}
                                className="group relative h-28 rounded-lg bg-gradient-to-br from-[#12263d] to-[#0a1829] border border-slate-700/80 p-3 flex flex-col justify-between overflow-hidden hover:border-sky-500/60 transition-colors"
                              >
                                <div className="flex items-center justify-between text-[11px]">
                                  <Badge variant="outline" className="border-slate-600 text-slate-200 text-[10px]">
                                    {cam.cameraType}
                                  </Badge>
                                  <span className={`font-semibold flex items-center gap-1 ${online ? 'text-emerald-400' : 'text-rose-400'}`}>
                                    <span className={`h-1.5 w-1.5 rounded-full ${online ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'}`} />
                                    {online ? 'Online' : cam.status}
                                  </span>
                                </div>
                                <div>
                                  <p className="text-xs font-semibold text-white truncate group-hover:text-sky-300">{cam.name}</p>
                                  <p className="text-[10px] text-slate-400 truncate">
                                    {cam.terminalName} • {cam.gateName}
                                  </p>
                                </div>
                              </Link>
                            );
                          })}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              </div>
            );
          }

          // 7. RECENT VIOLATIONS + LIVE ACTIVITY FEED
          if (w.id === 'violations_and_activity') {
            return (
              <div key={w.id} className={`${spanClass} space-y-2`}>
                {editMode && (
                  <div className="flex items-center justify-between px-2 py-1 rounded bg-muted/60 border border-border text-xs">
                    <span className="font-semibold">{w.title}</span>
                    {renderEditControls(w, idx)}
                  </div>
                )}
                <div className="grid gap-4 lg:grid-cols-2">
                  {/* Recent Violations Table */}
                  <Card>
                    <CardHeader className="pb-3 border-b border-border/60 flex flex-row items-center justify-between">
                      <div>
                        <CardTitle className="text-base flex items-center gap-2">
                          <AlertTriangle className="h-4 w-4 text-rose-500" /> Recent Violations
                        </CardTitle>
                        <CardDescription className="text-xs">Policy: Violation logged; taxi service remains allowed unless restricted</CardDescription>
                      </div>
                      <Button variant="outline" size="sm" className="h-7 text-xs" asChild>
                        <Link href="/violations">Review <ArrowRight className="ml-1 h-3 w-3" /></Link>
                      </Button>
                    </CardHeader>
                    <CardContent className="p-0">
                      {recentViolations.length === 0 ? (
                        <p className="py-10 text-center text-sm text-muted-foreground">No recent violations in selected window.</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead className="text-xs">Time</TableHead>
                                <TableHead className="text-xs">Terminal</TableHead>
                                <TableHead className="text-xs">Taxi</TableHead>
                                <TableHead className="text-xs">Violation</TableHead>
                                <TableHead className="text-right text-xs">Penalty</TableHead>
                                <TableHead className="text-right text-xs">Service</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {recentViolations.slice(0, 6).map((v: BureauRecentViolationItem) => (
                                <TableRow key={v.id} className="text-xs">
                                  <TableCell className="font-mono text-muted-foreground">{v.time}</TableCell>
                                  <TableCell>{v.terminalName}</TableCell>
                                  <TableCell>
                                    <button
                                      type="button"
                                      onClick={() => setSelectedPlate(v.plateNumber)}
                                      className="font-mono font-bold text-sky-600 dark:text-sky-400 hover:underline"
                                    >
                                      {v.plateNumber}
                                    </button>
                                  </TableCell>
                                  <TableCell className="capitalize">{v.type.replace(/_/g, ' ').toLowerCase()}</TableCell>
                                  <TableCell className="text-right font-mono font-semibold text-amber-600 dark:text-amber-400">{fmtMoney(v.penaltyAmount)} ETB</TableCell>
                                  <TableCell className="text-right">
                                    <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10">
                                      Allowed
                                    </Badge>
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Live Activity Feed */}
                  <Card>
                    <CardHeader className="pb-3 border-b border-border/60 flex flex-row items-center justify-between">
                      <div>
                        <CardTitle className="text-base flex items-center gap-2">
                          <Activity className="h-4 w-4 text-emerald-500" /> Live Activity Feed
                        </CardTitle>
                        <CardDescription className="text-xs">Entries, dispatches, wallet settlements & compliance events</CardDescription>
                      </div>
                    </CardHeader>
                    <CardContent className="p-4">
                      {recentActivity.length === 0 ? (
                        <p className="py-8 text-center text-sm text-muted-foreground">No recent activity in selected window.</p>
                      ) : (
                        <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1 scrollbar-thin">
                          {recentActivity.map((item: BureauActivityItem) => (
                            <div key={item.id} className="flex items-start gap-3 pb-2.5 border-b border-border/50 last:border-0 text-xs">
                              <span className="font-mono text-[11px] text-muted-foreground shrink-0 w-12">{item.time}</span>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-foreground">{item.title}</span>
                                  {item.plateNumber && (
                                    <button
                                      type="button"
                                      onClick={() => setSelectedPlate(item.plateNumber!)}
                                      className="font-mono text-[11px] font-bold text-sky-500 hover:underline shrink-0"
                                    >
                                      {item.plateNumber}
                                    </button>
                                  )}
                                </div>
                                <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{item.detail}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              </div>
            );
          }

          // 8. TERMINAL PROFIT MATRIX (DAILY & WEEKLY PROGRESS)
          if (w.id === 'terminal_leaderboard') {
            return (
              <Card key={w.id} className={spanClass}>
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-emerald-500" /> {w.title}
                    </CardTitle>
                    <CardDescription>{w.description}</CardDescription>
                  </div>
                  <div className="flex items-center">
                    {renderChartSwitcher(w)}
                    {renderEditControls(w, idx)}
                  </div>
                </CardHeader>
                <CardContent>
                  {data.terminalBreakdown.length === 0 ? (
                    <p className="py-10 text-center text-sm text-muted-foreground">No terminal data found.</p>
                  ) : w.chartType === 'table' ? (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Terminal</TableHead>
                            <TableHead className="text-right">Today Profit</TableHead>
                            <TableHead className="text-right">Weekly Profit</TableHead>
                            <TableHead className="text-right">Period Profit</TableHead>
                            <TableHead className="text-right">Trips (D/W)</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {data.terminalBreakdown.map((t: TerminalBreakdownItem) => {
                            const selected = terminalId === t.terminalId;
                            return (
                              <TableRow
                                key={t.terminalId}
                                onClick={() => setTerminalId(selected ? 'ALL' : t.terminalId)}
                                className={`cursor-pointer transition-colors ${selected ? 'bg-emerald-500/10 font-semibold' : 'hover:bg-muted/50'}`}
                              >
                                <TableCell className="text-xs">
                                  <div className="font-medium flex items-center gap-1.5">
                                    {t.terminalName}
                                    {selected && <Badge className="bg-emerald-600 text-white text-[9px] px-1">Focused</Badge>}
                                  </div>
                                  <span className="text-[10px] text-muted-foreground">{t.shareOfProfitPct}% share</span>
                                </TableCell>
                                <TableCell className="text-right font-mono text-xs text-emerald-600">{fmtMoney(t.profitToday)}</TableCell>
                                <TableCell className="text-right font-mono text-xs">{fmtMoney(t.profitWeek)}</TableCell>
                                <TableCell className="text-right font-mono text-xs font-bold">{fmtMoney(t.profitPeriod)}</TableCell>
                                <TableCell className="text-right font-mono text-xs">{t.dispatchesToday} / {t.dispatchesWeek}</TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height={265}>
                      <BarChart
                        data={data.terminalBreakdown}
                        onClick={(state: any) => {
                          const clicked = state?.activePayload?.[0]?.payload as TerminalBreakdownItem | undefined;
                          if (clicked?.terminalId) {
                            setTerminalId(terminalId === clicked.terminalId ? 'ALL' : clicked.terminalId);
                          }
                        }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                        <XAxis dataKey="terminalName" fontSize={11} stroke="hsl(var(--muted-foreground))" />
                        <YAxis fontSize={11} stroke="hsl(var(--muted-foreground))" />
                        <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="profitToday" name="Today Profit (ETB)" fill="#10b981" radius={[4, 4, 0, 0]} className="cursor-pointer" />
                        <Bar dataKey="profitWeek" name="Weekly Profit (ETB)" fill="#0ea5e9" radius={[4, 4, 0, 0]} className="cursor-pointer" />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>
            );
          }

          // 9. PROFIT & REVENUE TREND
          if (w.id === 'profit_trend') {
            return (
              <Card key={w.id} className={spanClass}>
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <DollarSign className="h-4 w-4 text-emerald-600" /> {w.title}
                    </CardTitle>
                    <CardDescription>{w.description}</CardDescription>
                  </div>
                  <div className="flex items-center">
                    {renderChartSwitcher(w)}
                    {renderEditControls(w, idx)}
                  </div>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={265}>
                    {w.chartType === 'bar' ? (
                      <BarChart data={data.timeSeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                        <XAxis dataKey="label" fontSize={11} stroke="hsl(var(--muted-foreground))" />
                        <YAxis fontSize={11} stroke="hsl(var(--muted-foreground))" />
                        <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="dispatchRevenue" name="Dispatch Fees (ETB)" stackId="a" fill="#10b981" />
                        <Bar dataKey="penaltyRevenue" name="Penalty Fines (ETB)" stackId="a" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    ) : w.chartType === 'line' ? (
                      <LineChart data={data.timeSeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                        <XAxis dataKey="label" fontSize={11} stroke="hsl(var(--muted-foreground))" />
                        <YAxis fontSize={11} stroke="hsl(var(--muted-foreground))" />
                        <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Line type="monotone" dataKey="totalProfit" name="Total Profit (ETB)" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
                        <Line type="monotone" dataKey="dispatchRevenue" name="Dispatch Fees (ETB)" stroke="#0ea5e9" strokeWidth={2} />
                        <Line type="monotone" dataKey="penaltyRevenue" name="Penalty Fines (ETB)" stroke="#f59e0b" strokeWidth={2} />
                      </LineChart>
                    ) : (
                      <AreaChart data={data.timeSeries}>
                        <defs>
                          <linearGradient id="biProfitGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                            <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                          </linearGradient>
                          <linearGradient id="biPenGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                        <XAxis dataKey="label" fontSize={11} stroke="hsl(var(--muted-foreground))" />
                        <YAxis fontSize={11} stroke="hsl(var(--muted-foreground))" />
                        <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Area type="monotone" dataKey="totalProfit" name="Total Profit (ETB)" stroke="#10b981" strokeWidth={2.5} fill="url(#biProfitGrad)" />
                        <Area type="monotone" dataKey="penaltyRevenue" name="Penalty Fines (ETB)" stroke="#f59e0b" strokeWidth={1.8} fill="url(#biPenGrad)" />
                      </AreaChart>
                    )}
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            );
          }

          // 10. ROUTE CORRIDOR PROFITABILITY
          if (w.id === 'route_performance') {
            return (
              <Card key={w.id} className={spanClass}>
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <RouteIcon className="h-4 w-4 text-sky-500" /> {w.title}
                    </CardTitle>
                    <CardDescription>{w.description}</CardDescription>
                  </div>
                  <div className="flex items-center">
                    {renderChartSwitcher(w)}
                    {renderEditControls(w, idx)}
                  </div>
                </CardHeader>
                <CardContent>
                  {data.routePerformance.length === 0 ? (
                    <p className="py-10 text-center text-sm text-muted-foreground">No dispatches recorded in this window.</p>
                  ) : w.chartType === 'table' ? (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Corridor</TableHead>
                          <TableHead className="text-right">Trips</TableHead>
                          <TableHead className="text-right">Avg Fee</TableHead>
                          <TableHead className="text-right">Revenue (ETB)</TableHead>
                          <TableHead className="text-right">Share</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.routePerformance.map((r: RoutePerfItem) => (
                          <TableRow key={r.route}>
                            <TableCell className="text-xs font-medium">{r.route}</TableCell>
                            <TableCell className="text-right font-mono text-xs">{r.dispatches}</TableCell>
                            <TableCell className="text-right font-mono text-xs">{fmtMoney(r.avgFee)}</TableCell>
                            <TableCell className="text-right font-mono text-xs font-bold text-emerald-600">{fmtMoney(r.revenue)}</TableCell>
                            <TableCell className="text-right font-mono text-xs">{r.sharePct}%</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  ) : (
                    <ResponsiveContainer width="100%" height={260}>
                      <BarChart data={data.routePerformance.slice(0, 7)} layout="vertical">
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                        <XAxis type="number" fontSize={11} stroke="hsl(var(--muted-foreground))" />
                        <YAxis type="category" dataKey="route" fontSize={10} width={135} stroke="hsl(var(--muted-foreground))" />
                        <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
                        <Bar dataKey="revenue" name="Revenue (ETB)" fill="#0ea5e9" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>
            );
          }

          // 11. PEAK HOURS OPERATIONAL LOAD
          if (w.id === 'peak_hours') {
            return (
              <Card key={w.id} className={spanClass}>
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Clock className="h-4 w-4 text-amber-500" /> {w.title}
                    </CardTitle>
                    <CardDescription>{w.description}</CardDescription>
                  </div>
                  <div className="flex items-center">
                    {renderChartSwitcher(w)}
                    {renderEditControls(w, idx)}
                  </div>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={260}>
                    {w.chartType === 'bar' ? (
                      <BarChart data={data.peakHours}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                        <XAxis dataKey="hour" fontSize={10} stroke="hsl(var(--muted-foreground))" />
                        <YAxis fontSize={11} stroke="hsl(var(--muted-foreground))" />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="checkIns" name="Gate Check-Ins" fill="#8b5cf6" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="dispatches" name="Dispatches Out" fill="#10b981" radius={[3, 3, 0, 0]} />
                      </BarChart>
                    ) : w.chartType === 'line' ? (
                      <LineChart data={data.peakHours}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                        <XAxis dataKey="hour" fontSize={10} stroke="hsl(var(--muted-foreground))" />
                        <YAxis fontSize={11} stroke="hsl(var(--muted-foreground))" />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Line type="monotone" dataKey="checkIns" name="Gate Check-Ins" stroke="#8b5cf6" strokeWidth={2} />
                        <Line type="monotone" dataKey="dispatches" name="Dispatches Out" stroke="#10b981" strokeWidth={2} />
                      </LineChart>
                    ) : (
                      <AreaChart data={data.peakHours}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                        <XAxis dataKey="hour" fontSize={10} stroke="hsl(var(--muted-foreground))" />
                        <YAxis fontSize={11} stroke="hsl(var(--muted-foreground))" />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Area type="monotone" dataKey="checkIns" name="Gate Check-Ins" stroke="#8b5cf6" fill="#8b5cf6" fillOpacity={0.2} />
                        <Area type="monotone" dataKey="dispatches" name="Dispatches Out" stroke="#10b981" fill="#10b981" fillOpacity={0.2} />
                      </AreaChart>
                    )}
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            );
          }

          // 12. FLEET & PAYMENT COLLECTION MIX
          if (w.id === 'fleet_payment') {
            return (
              <Card key={w.id} className={spanClass}>
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Bus className="h-4 w-4 text-primary" /> {w.title}
                    </CardTitle>
                    <CardDescription>{w.description}</CardDescription>
                  </div>
                  <div className="flex items-center">
                    {renderChartSwitcher(w)}
                    {renderEditControls(w, idx)}
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <p className="text-xs font-semibold text-center text-muted-foreground mb-1">Revenue by Fleet Type</p>
                      {data.vehicleTypeBreakdown.length === 0 ? (
                        <p className="py-12 text-center text-xs text-muted-foreground">No fleet revenue data</p>
                      ) : w.chartType === 'bar' ? (
                        <ResponsiveContainer width="100%" height={200}>
                          <BarChart data={data.vehicleTypeBreakdown}>
                            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                            <XAxis dataKey="type" fontSize={10} />
                            <YAxis fontSize={10} />
                            <Tooltip />
                            <Bar dataKey="revenue" name="ETB" fill="#10b981" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      ) : (
                        <ResponsiveContainer width="100%" height={200}>
                          <PieChart>
                            <Pie data={data.vehicleTypeBreakdown} dataKey="revenue" nameKey="type" cx="50%" cy="50%" innerRadius={42} outerRadius={72}>
                              {data.vehicleTypeBreakdown.map((_: VehicleMixItem, i: number) => (
                                <Cell key={i} fill={BI_COLORS[i % BI_COLORS.length]} />
                              ))}
                            </Pie>
                            <Tooltip />
                            <Legend wrapperStyle={{ fontSize: 11 }} />
                          </PieChart>
                        </ResponsiveContainer>
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-center text-muted-foreground mb-1">Payment Status (ETB)</p>
                      <ResponsiveContainer width="100%" height={200}>
                        <PieChart>
                          <Pie data={data.paymentStatusBreakdown} dataKey="amount" nameKey="status" cx="50%" cy="50%" innerRadius={42} outerRadius={72}>
                            <Cell fill="#10b981" />
                            <Cell fill="#f59e0b" />
                          </Pie>
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          }

          // 13. DISPATCHER LEADERBOARD
          if (w.id === 'dispatcher_leaderboard') {
            return (
              <Card key={w.id} className={spanClass}>
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Users className="h-4 w-4 text-indigo-500" /> {w.title}
                    </CardTitle>
                    <CardDescription>{w.description}</CardDescription>
                  </div>
                  <div className="flex items-center">
                    {renderChartSwitcher(w)}
                    {renderEditControls(w, idx)}
                  </div>
                </CardHeader>
                <CardContent>
                  {data.dispatcherLeaderboard.length === 0 ? (
                    <p className="py-10 text-center text-sm text-muted-foreground">No dispatcher activity in this period.</p>
                  ) : w.chartType === 'bar' ? (
                    <ResponsiveContainer width="100%" height={240}>
                      <BarChart data={data.dispatcherLeaderboard}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                        <XAxis dataKey="dispatcherName" fontSize={11} />
                        <YAxis fontSize={11} />
                        <Tooltip />
                        <Bar dataKey="revenue" name="Collected (ETB)" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Dispatcher</TableHead>
                          <TableHead>Terminal</TableHead>
                          <TableHead className="text-right">Dispatches</TableHead>
                          <TableHead className="text-right">Revenue (ETB)</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.dispatcherLeaderboard.map((d: DispatcherPerfItem) => (
                          <TableRow key={d.dispatcherId}>
                            <TableCell className="text-xs font-medium">{d.dispatcherName}</TableCell>
                            <TableCell className="text-xs text-muted-foreground">{d.terminalName}</TableCell>
                            <TableCell className="text-right font-mono text-xs">{d.dispatches}</TableCell>
                            <TableCell className="text-right font-mono text-xs font-bold text-emerald-600">{fmtMoney(d.revenue)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            );
          }

          return null;
        })}
      </div>

      {/* Collapsible Legacy Feed Section */}
      {legacyFeedSection && (
        <div className="space-y-3 pt-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowOpsFeeds((v: boolean) => !v)}
            className="text-xs"
          >
            {showOpsFeeds ? <EyeOff className="mr-1.5 h-3.5 w-3.5" /> : <Eye className="mr-1.5 h-3.5 w-3.5" />}
            {showOpsFeeds ? 'Hide Detailed Operational Tables' : 'Show Detailed Operational Tables (Dispatches, Audit & Overrides)'}
          </Button>
          {showOpsFeeds && legacyFeedSection}
        </div>
      )}

      {/* Alerts & Exceptions Modal (from Client Prototype) */}
      <Dialog open={alertsOpen} onOpenChange={setAlertsOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Bell className="h-5 w-5 text-amber-500" /> Alerts & Operational Exceptions
            </DialogTitle>
            <DialogDescription className="text-xs">
              Live exception summary across selected terminals ({data.filters.terminalName}).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-lg border border-border bg-muted/30 flex items-start gap-3">
              <span className={`h-2.5 w-2.5 rounded-full mt-1 shrink-0 ${(s.pendingPaymentsCount ?? 0) > 0 ? 'bg-rose-500' : 'bg-emerald-500'}`} />
              <div className="flex-1">
                <p className="font-semibold">Exit Payment Reconciliation</p>
                <p className="text-muted-foreground mt-0.5">
                  {(s.pendingPaymentsCount ?? 0) > 0
                    ? `${s.pendingPaymentsCount} dispatch payment(s) awaiting confirmation (${fmtMoney(s.pendingRevenue)} ETB pending).`
                    : 'All recorded exits in this window are settled and paid.'}
                </p>
              </div>
              <Button size="sm" variant="outline" className="h-7 text-xs" asChild>
                <Link href="/dispatch-fees">Review</Link>
              </Button>
            </div>

            <div className="p-3 rounded-lg border border-border bg-muted/30 flex items-start gap-3">
              <span className={`h-2.5 w-2.5 rounded-full mt-1 shrink-0 ${s.openViolationsCount > 0 ? 'bg-amber-500' : 'bg-emerald-500'}`} />
              <div className="flex-1">
                <p className="font-semibold">Terminal & Assignment Compliance</p>
                <p className="text-muted-foreground mt-0.5">
                  {s.openViolationsCount} open violation record(s) logged. Operational rule: service remains allowed unless restricted.
                </p>
              </div>
              <Button size="sm" variant="outline" className="h-7 text-xs" asChild>
                <Link href="/violations">Open</Link>
              </Button>
            </div>

            <div className="p-3 rounded-lg border border-border bg-muted/30 flex items-start gap-3">
              <span className={`h-2.5 w-2.5 rounded-full mt-1 shrink-0 ${(s.camerasOffline ?? 0) > 0 ? 'bg-rose-500' : 'bg-emerald-500'}`} />
              <div className="flex-1">
                <p className="font-semibold">Camera & ALPR Gate Health</p>
                <p className="text-muted-foreground mt-0.5">
                  {s.camerasOnline ?? 0} of {s.camerasTotal ?? cameras.length} cameras active ({s.camerasOffline ?? 0} offline/maintenance).
                </p>
              </div>
              <Button size="sm" variant="outline" className="h-7 text-xs" asChild>
                <Link href="/cameras">Cameras</Link>
              </Button>
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" onClick={() => setAlertsOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Terminal Detail Modal (from Client Prototype) */}
      <Dialog open={!!detailTerminal} onOpenChange={(o: boolean) => !o && setDetailTerminal(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-sky-500" /> Terminal Detail: {detailTerminal?.terminalName}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Live operational summary for {detailTerminal?.code}
            </DialogDescription>
          </DialogHeader>
          {detailTerminal && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-lg border bg-muted/30">
                  <span className="text-muted-foreground block">Assigned / Present</span>
                  <span className="font-bold text-sm">{detailTerminal.assignedVehicles ?? 0} / {detailTerminal.presentVehicles ?? 0}</span>
                </div>
                <div className="p-2.5 rounded-lg border bg-muted/30">
                  <span className="text-muted-foreground block">Compliance Rate</span>
                  <span className="font-bold text-sm text-emerald-500">{detailTerminal.complianceRatePct}%</span>
                </div>
                <div className="p-2.5 rounded-lg border bg-muted/30">
                  <span className="text-muted-foreground block">Today Profit</span>
                  <span className="font-bold text-sm text-emerald-500">{fmtMoney(detailTerminal.profitToday)} ETB</span>
                </div>
                <div className="p-2.5 rounded-lg border bg-muted/30">
                  <span className="text-muted-foreground block">Weekly Profit</span>
                  <span className="font-bold text-sm">{fmtMoney(detailTerminal.profitWeek)} ETB</span>
                </div>
                <div className="p-2.5 rounded-lg border bg-muted/30">
                  <span className="text-muted-foreground block">Live Queue / Avg Wait</span>
                  <span className="font-bold text-sm">{detailTerminal.currentWaiting} ({detailTerminal.avgWaitMinutes ?? 0} min)</span>
                </div>
                <div className="p-2.5 rounded-lg border bg-muted/30">
                  <span className="text-muted-foreground block">Violations</span>
                  <span className="font-bold text-sm text-rose-500">{detailTerminal.violationsCount}</span>
                </div>
              </div>
            </div>
          )}
          <DialogFooter className="gap-2">
            {detailTerminal && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setTerminalId(detailTerminal.terminalId);
                  setDetailTerminal(null);
                }}
              >
                Filter Dashboard to Terminal
              </Button>
            )}
            <Button size="sm" onClick={() => setDetailTerminal(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Taxi 360 Profile Modal (when clicking plate in Violations or Activity Feed) */}
      <VehicleHistoryModal
        open={!!selectedPlate}
        onOpenChange={(o: boolean) => !o && setSelectedPlate(null)}
        vehicleIdOrPlate={selectedPlate}
      />

      {/* PowerBI Visual Customization Modal */}
      <Dialog open={customizeOpen} onOpenChange={setCustomizeOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-500" /> Customize Dashboard Visuals
            </DialogTitle>
            <DialogDescription>
              Toggle executive panels, reorder sections, or reset to default layout.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
            {widgets.map((w: WidgetConfig, i: number) => (
              <div key={w.id} className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-muted/30">
                <div className="pr-3">
                  <p className="text-xs font-semibold">{w.title}</p>
                  <p className="text-[11px] text-muted-foreground">{w.description}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => moveWidget(w.id, -1)} disabled={i === 0}>
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => moveWidget(w.id, 1)} disabled={i === widgets.length - 1}>
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant={w.visible ? 'default' : 'outline'}
                    className="h-7 text-xs px-2.5"
                    onClick={() => toggleWidgetVisibility(w.id)}
                  >
                    {w.visible ? 'Shown' : 'Hidden'}
                  </Button>
                </div>
              </div>
            ))}
          </div>
          <DialogFooter className="flex justify-between sm:justify-between">
            <Button variant="ghost" size="sm" onClick={resetLayout}>
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reset Defaults
            </Button>
            <Button size="sm" onClick={() => setCustomizeOpen(false)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* PowerBI Dynamic KPI Card Builder Modal */}
      <Dialog open={kpiModalOpen} onOpenChange={setKpiModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Target className="h-5 w-5 text-emerald-600" /> Add Dynamic Terminal KPI Card
            </DialogTitle>
            <DialogDescription>
              Pin any live terminal metric & target goal (for example: Megenagna Daily or Weekly Profit).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddCustomKpi} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Terminal Scope</label>
              <Select value={newKpiTerminal} onValueChange={setNewKpiTerminal}>
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="SELECTED">Follow Active Slicer Selection</SelectItem>
                  <SelectItem value="ALL">All Terminals (Bureau Total)</SelectItem>
                  {data.filters.terminals.map((t: TerminalOption) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name} ({t.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Metric / Measure</label>
              <Select value={newKpiMetric} onValueChange={(v: string) => setNewKpiMetric(v as CustomMetricKey)}>
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(METRIC_LABELS) as CustomMetricKey[]).map((key: CustomMetricKey) => (
                    <SelectItem key={key} value={key}>
                      {METRIC_LABELS[key].label} ({METRIC_LABELS[key].unit})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Card Title (Optional)</label>
              <Input
                value={newKpiTitle}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewKpiTitle(e.target.value)}
                placeholder="e.g. Megenagna Weekly Profit Target"
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Target Goal ({METRIC_LABELS[newKpiMetric].unit})</label>
              <Input
                type="number"
                value={newKpiTarget}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewKpiTarget(e.target.value)}
                placeholder="e.g. 50000"
                className="text-xs"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setKpiModalOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white">
                Pin KPI Card
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
