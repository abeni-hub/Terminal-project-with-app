'use client';

import { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/src/services/api';
import type { BureauAnalyticsData, TerminalBreakdownItem } from '@/src/types/dashboard';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LoadingSkeleton, ErrorState } from '@/src/components/states';
import {
  Building2, TrendingUp, TrendingDown, DollarSign, Bus, Route as RouteIcon,
  AlertTriangle, Clock, CheckCircle2, SlidersHorizontal, Plus, Trash2,
  ArrowUp, ArrowDown, Maximize2, Minimize2, Download, RefreshCw,
  BarChart3, LineChart as LineChartIcon, PieChart as PieChartIcon,
  Table as TableIcon, RotateCcw, Target, Users, ShieldCheck, Filter, X,
  Eye, EyeOff, Sparkles, Activity
} from 'lucide-react';
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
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
  | 'profit_trend'
  | 'terminal_leaderboard'
  | 'route_performance'
  | 'peak_hours'
  | 'fleet_payment'
  | 'dispatcher_leaderboard'
  | 'violations_mix';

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
  { id: 'kpi_summary', title: 'Bureau Executive KPIs', description: 'Profit, collection, dispatches, turnaround & compliance', visible: true, span: 'full', chartType: 'table', allowedTypes: ['table'] },
  { id: 'custom_kpis', title: 'Custom PowerBI KPI Pins', description: 'User-defined terminal targets & progress cards', visible: true, span: 'full', chartType: 'table', allowedTypes: ['table'] },
  { id: 'profit_trend', title: 'Profit & Revenue Trend', description: 'Dispatch fee profit vs violation penalty fines over time', visible: true, span: 'half', chartType: 'area', allowedTypes: ['area', 'bar', 'line'] },
  { id: 'terminal_leaderboard', title: 'Terminal Progress & Profit Matrix', description: 'Daily & weekly profit by terminal (click any terminal to cross-filter)', visible: true, span: 'half', chartType: 'bar', allowedTypes: ['bar', 'table'] },
  { id: 'route_performance', title: 'Route Corridor Profitability', description: 'Top origin-destination routes ranked by revenue & trips', visible: true, span: 'half', chartType: 'bar', allowedTypes: ['bar', 'table'] },
  { id: 'peak_hours', title: 'Peak Hours Operational Load', description: '24-hour check-ins vs dispatches profile', visible: true, span: 'half', chartType: 'area', allowedTypes: ['area', 'bar', 'line'] },
  { id: 'fleet_payment', title: 'Fleet Type & Payment Collection Mix', description: 'Revenue split by vehicle type and payment status', visible: true, span: 'half', chartType: 'pie', allowedTypes: ['pie', 'bar'] },
  { id: 'dispatcher_leaderboard', title: 'Top Dispatchers & Revenue Collectors', description: 'Dispatcher output and fees collected in selected window', visible: true, span: 'half', chartType: 'table', allowedTypes: ['table', 'bar'] },
  { id: 'violations_mix', title: 'Violations & Penalty Revenue Breakdown', description: 'Compliance incidents & fine recovery by category', visible: false, span: 'half', chartType: 'bar', allowedTypes: ['bar', 'table'] },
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

const STORAGE_WIDGETS_KEY = 'aato_bureau_bi_widgets_v1';
const STORAGE_KPIS_KEY = 'aato_bureau_bi_custom_kpis_v1';

const fmtMoney = (n: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n || 0);

export function BureauAnalyticsDashboard({
  legacyFeedSection,
}: {
  legacyFeedSection?: React.ReactNode;
}) {
  // PowerBI Slicer State
  const [terminalId, setTerminalId] = useState<string>('ALL');
  const [period, setPeriod] = useState<'today' | 'weekly' | 'monthly' | 'quarterly' | 'custom'>('weekly');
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

  // PowerBI Layout & Custom KPI Builder State
  const [widgets, setWidgets] = useState<WidgetConfig[]>(DEFAULT_WIDGETS);
  const [customKpis, setCustomKpis] = useState<CustomKpiCard[]>([]);
  const [editMode, setEditMode] = useState<boolean>(false);
  const [customizeOpen, setCustomizeOpen] = useState<boolean>(false);
  const [kpiModalOpen, setKpiModalOpen] = useState<boolean>(false);

  // New Custom KPI Form State
  const [newKpiTitle, setNewKpiTitle] = useState('');
  const [newKpiTerminal, setNewKpiTerminal] = useState('SELECTED');
  const [newKpiMetric, setNewKpiMetric] = useState<CustomMetricKey>('profitToday');
  const [newKpiTarget, setNewKpiTarget] = useState('10000');

  // Hydrate saved PowerBI layout & custom KPI pins
  useEffect(() => {
    try {
      const savedWidgets = localStorage.getItem(STORAGE_WIDGETS_KEY);
      if (savedWidgets) {
        const parsed: WidgetConfig[] = JSON.parse(savedWidgets);
        // Merge with DEFAULT_WIDGETS so any newly added widgets remain discoverable
        const byId = new Map(parsed.map((w) => [w.id, w]));
        const merged = DEFAULT_WIDGETS.map((dw) => (byId.has(dw.id) ? { ...dw, ...byId.get(dw.id)! } : dw));
        // Preserve saved order for known widgets
        const ordered = parsed
          .map((pw) => merged.find((m) => m.id === pw.id))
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
    persistWidgets(widgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w)));
  };

  const changeWidgetChartType = (id: WidgetId, chartType: ChartVariant) => {
    persistWidgets(widgets.map((w) => (w.id === id ? { ...w, chartType } : w)));
  };

  const toggleWidgetSpan = (id: WidgetId) => {
    persistWidgets(widgets.map((w) => (w.id === id ? { ...w, span: w.span === 'full' ? 'half' : 'full' } : w)));
  };

  const moveWidget = (id: WidgetId, dir: -1 | 1) => {
    const idx = widgets.findIndex((w) => w.id === id);
    if (idx < 0) return;
    const target = idx + dir;
    if (target < 0 || target >= widgets.length) return;
    const copy = [...widgets];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    persistWidgets(copy);
  };

  const resetLayout = () => {
    persistWidgets(DEFAULT_WIDGETS);
  };

  const resetSlicers = () => {
    setTerminalId('ALL');
    setPeriod('weekly');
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
  };

  const removeCustomKpi = (id: string) => {
    persistKpis(customKpis.filter((k) => k.id !== id));
  };

  // Compute live value for any Custom KPI Card
  const computeCustomKpiValue = (card: CustomKpiCard): { value: number; subtitle: string } => {
    if (!data) return { value: 0, subtitle: '' };

    const resolveFromItems = (items: TerminalBreakdownItem[], metric: CustomMetricKey): number => {
      if (items.length === 0) return 0;
      if (metric === 'collectionRatePct' || metric === 'complianceRatePct' || metric === 'utilizationPct') {
        const avg = items.reduce((s, i) => s + (i[metric] || 0), 0) / items.length;
        return Number(avg.toFixed(1));
      }
      return Number(items.reduce((s, i) => s + (i[metric] || 0), 0).toFixed(2));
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

  // Export CSV report
  const handleExportCsv = () => {
    if (!data) return;
    const headers = [
      'Terminal Name', 'Code', 'Status', 'Profit Today (ETB)', 'Profit Weekly (ETB)',
      'Profit Period (ETB)', 'Dispatch Revenue (ETB)', 'Penalty Fines (ETB)',
      'Collection Rate %', 'Dispatches Today', 'Dispatches Week', 'Dispatches Period',
      'Live Queue', 'Utilization %', 'Violations', 'Compliance %', 'Profit Share %',
    ];
    const rows = data.terminalBreakdown.map((t: TerminalBreakdownItem) => [
      `"${t.terminalName}"`, t.code, t.status, t.profitToday, t.profitWeek,
      t.profitPeriod, t.dispatchRevenue, t.penaltyRevenue, t.collectionRatePct,
      t.dispatchesToday, t.dispatchesWeek, t.dispatchesPeriod, t.currentWaiting,
      t.utilizationPct, t.violationsCount, t.complianceRatePct, t.shareOfProfitPct,
    ]);
    const csvContent = [headers.join(','), ...rows.map((r: (string | number)[]) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `transport_bureau_analytics_${period}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Chart Type Toggle helper UI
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
        {w.allowedTypes.map((t) => (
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

  // Layout controls shown when Edit Mode is active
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
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <LoadingSkeleton key={i} rows={1} />
          ))}
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return <ErrorState message="Failed to load Transport Bureau Analytics." onRetry={refetch} />;
  }

  const visibleWidgets = widgets.filter((w) => w.visible);

  return (
    <div className="space-y-5">
      {/* Top Executive Header + PowerBI Controls */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Transport Bureau Intelligence</h1>
            <Badge className="bg-emerald-500/15 text-emerald-700 border-emerald-200 font-semibold">
              <Activity className="mr-1 h-3 w-3 animate-pulse" />
              {data.filters.terminalName}
            </Badge>
            <Badge variant="outline" className="font-mono text-xs uppercase">
              {period === 'today' ? 'Daily (Today)' : period}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            Dynamic PowerBI-style terminal profitability, dispatch velocity, compliance & corridor analytics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={autoRefresh ? 'default' : 'outline'}
            size="sm"
            onClick={() => setAutoRefresh((v) => !v)}
            className="text-xs"
          >
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Live: {autoRefresh ? '15s' : 'Off'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setEditMode((v) => !v)} className={`text-xs ${editMode ? 'border-primary text-primary bg-primary/5' : ''}`}>
            <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" />
            {editMode ? 'Done Editing' : 'Edit Layout'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setCustomizeOpen(true)} className="text-xs">
            <Sparkles className="mr-1.5 h-3.5 w-3.5 text-amber-500" />
            Visuals ({visibleWidgets.length}/{widgets.length})
          </Button>
          <Button variant="default" size="sm" onClick={() => setKpiModalOpen(true)} className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white">
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Add KPI Card
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportCsv} className="text-xs">
            <Download className="mr-1.5 h-3.5 w-3.5" />
            Export CSV
          </Button>
        </div>
      </div>

      {/* PowerBI Dynamic Slicer Ribbon */}
      <Card className="border-primary/20 bg-card/80 backdrop-blur-sm">
        <CardContent className="p-3.5 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* Terminal Slicer */}
            <div className="flex items-center gap-1.5 min-w-[210px]">
              <Building2 className="h-4 w-4 text-primary shrink-0" />
              <Select value={terminalId} onValueChange={setTerminalId}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Select Terminal" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Bureau Terminals ({data.filters.terminals.length})</SelectItem>
                  {data.filters.terminals.map((t: TerminalOption) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name} ({t.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Period Slicer */}
            <div className="flex items-center rounded-md border border-border bg-muted/50 p-0.5 text-xs">
              {(
                [
                  { id: 'today', label: 'Daily' },
                  { id: 'weekly', label: 'Weekly' },
                  { id: 'monthly', label: 'Monthly' },
                  { id: 'quarterly', label: 'Quarterly' },
                  { id: 'custom', label: 'Custom' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriod(p.id)}
                  className={`px-2.5 py-1 rounded font-medium transition-all ${
                    period === p.id
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {period === 'custom' && (
              <div className="flex items-center gap-1.5">
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-8 w-36 text-xs" />
                <span className="text-xs text-muted-foreground">to</span>
                <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-8 w-36 text-xs" />
              </div>
            )}

            {/* Vehicle Type Slicer */}
            <div className="w-36">
              <Select value={vehicleType} onValueChange={setVehicleType}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Vehicle Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Vehicle Types</SelectItem>
                  <SelectItem value="BUS">BUS</SelectItem>
                  <SelectItem value="MINIBUS">MINIBUS</SelectItem>
                  <SelectItem value="COASTER">COASTER</SelectItem>
                  <SelectItem value="TRUCK">TRUCK</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Payment Status Slicer */}
            <div className="w-36">
              <Select value={paymentStatus} onValueChange={setPaymentStatus}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Payment Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Payments</SelectItem>
                  <SelectItem value="PAID">PAID Only</SelectItem>
                  <SelectItem value="PENDING">PENDING Only</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {(terminalId !== 'ALL' || period !== 'weekly' || vehicleType !== 'ALL' || paymentStatus !== 'ALL') && (
              <Button variant="ghost" size="sm" onClick={resetSlicers} className="h-8 text-xs text-muted-foreground">
                <RotateCcw className="mr-1 h-3.5 w-3.5" /> Reset Slicers
              </Button>
            )}
          </div>

          {/* Quick Terminal Cross-Filter Pills */}
          {data.terminalBreakdown.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/60 text-xs">
              <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1 mr-1">
                <Filter className="h-3 w-3" /> Quick Focus:
              </span>
              <button
                type="button"
                onClick={() => setTerminalId('ALL')}
                className={`px-2.5 py-0.5 rounded-full border text-[11px] font-medium transition-colors ${
                  terminalId === 'ALL'
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-muted/40 text-muted-foreground hover:text-foreground border-border'
                }`}
              >
                All Terminals
              </button>
              {data.terminalBreakdown.map((t: TerminalBreakdownItem) => {
                const active = terminalId === t.terminalId;
                return (
                  <button
                    key={t.terminalId}
                    type="button"
                    onClick={() => setTerminalId(active ? 'ALL' : t.terminalId)}
                    className={`px-2.5 py-0.5 rounded-full border text-[11px] font-medium transition-colors flex items-center gap-1.5 ${
                      active
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                        : 'bg-muted/40 text-foreground/80 hover:bg-muted border-border'
                    }`}
                  >
                    <span>{t.terminalName}</span>
                    <span className={`font-mono text-[10px] ${active ? 'text-emerald-100' : 'text-emerald-600 font-semibold'}`}>
                      {fmtMoney(t.profitPeriod)} ETB
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Selected Terminal Spotlight Banner (when focused on a specific terminal e.g. Megenagna) */}
      {activeTerminalObj && (
        <Card className="border-emerald-500/30 bg-emerald-500/5">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-emerald-600" />
                <span className="font-bold text-base">{activeTerminalObj.terminalName} Spotlight</span>
                <Badge variant="outline" className="font-mono text-xs">{activeTerminalObj.code}</Badge>
                <Badge className="bg-emerald-600 text-white text-[10px]">{activeTerminalObj.shareOfProfitPct}% of Bureau Profit</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Today Profit: <strong className="text-foreground">{fmtMoney(activeTerminalObj.profitToday)} ETB</strong> ({activeTerminalObj.dispatchesToday} trips) •
                Weekly Profit: <strong className="text-foreground">{fmtMoney(activeTerminalObj.profitWeek)} ETB</strong> ({activeTerminalObj.dispatchesWeek} trips) •
                Waiting Queue: <strong className="text-foreground">{activeTerminalObj.currentWaiting}/{activeTerminalObj.capacity} bays ({activeTerminalObj.utilizationPct}%)</strong>
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button size="sm" variant="outline" className="text-xs" onClick={() => handlePinTerminalKpi(activeTerminalObj)}>
                <Target className="mr-1.5 h-3.5 w-3.5 text-emerald-600" /> Pin {activeTerminalObj.terminalName} KPI
              </Button>
              <Button size="sm" variant="ghost" className="text-xs" onClick={() => setTerminalId('ALL')}>
                <X className="mr-1 h-3.5 w-3.5" /> Clear Focus
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Dynamic PowerBI Widget Grid */}
      <div className="grid gap-4 lg:grid-cols-2">
        {visibleWidgets.map((w, idx) => {
          const spanClass = w.span === 'full' ? 'lg:col-span-2' : 'lg:col-span-1';

          // 1. EXECUTIVE KPI SUMMARY
          if (w.id === 'kpi_summary') {
            const s = data.summary;
            return (
              <div key={w.id} className={`${spanClass} space-y-2`}>
                {editMode && (
                  <div className="flex items-center justify-between px-2 py-1 rounded bg-muted/60 border border-border text-xs">
                    <span className="font-semibold">{w.title}</span>
                    {renderEditControls(w, idx)}
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                  <Card className="border-emerald-500/25">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Total Profit</span>
                        <DollarSign className="h-4 w-4 text-emerald-600" />
                      </div>
                      <div className="text-xl font-bold mt-1 text-emerald-600">{fmtMoney(s.totalProfit)} ETB</div>
                      <div className="flex items-center gap-1 mt-1 text-[11px]">
                        {s.growthVsPreviousPct >= 0 ? (
                          <span className="text-emerald-600 flex items-center font-medium">
                            <TrendingUp className="h-3 w-3 mr-0.5" /> +{s.growthVsPreviousPct}%
                          </span>
                        ) : (
                          <span className="text-rose-600 flex items-center font-medium">
                            <TrendingDown className="h-3 w-3 mr-0.5" /> {s.growthVsPreviousPct}%
                          </span>
                        )}
                        <span className="text-muted-foreground">vs prev period</span>
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Dispatch Fees</span>
                        <CheckCircle2 className="h-4 w-4 text-sky-500" />
                      </div>
                      <div className="text-xl font-bold mt-1">{fmtMoney(s.dispatchRevenue)} ETB</div>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        Paid: <strong className="text-emerald-600">{s.collectionRatePct}%</strong> ({fmtMoney(s.paidRevenue)} ETB)
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Penalty Revenue</span>
                        <AlertTriangle className="h-4 w-4 text-amber-500" />
                      </div>
                      <div className="text-xl font-bold mt-1">{fmtMoney(s.penaltyRevenue)} ETB</div>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        {s.violationsCount} violations ({s.openViolationsCount} open)
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Dispatched Trips</span>
                        <Bus className="h-4 w-4 text-primary" />
                      </div>
                      <div className="text-xl font-bold mt-1">{s.totalDispatches}</div>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        Avg Fee: <strong>{fmtMoney(s.avgFeePerDispatch)} ETB</strong>
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Queue & Utilization</span>
                        <Clock className="h-4 w-4 text-indigo-500" />
                      </div>
                      <div className="text-xl font-bold mt-1">{s.utilizationPct}% <span className="text-xs font-normal text-muted-foreground">({s.activeQueueCount}/{s.totalCapacity})</span></div>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        Turnaround: <strong>{s.avgTurnaroundMinutes} min</strong>
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Compliance & ALPR</span>
                        <ShieldCheck className="h-4 w-4 text-emerald-500" />
                      </div>
                      <div className="text-xl font-bold mt-1 text-emerald-600">{s.complianceRatePct}%</div>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        ALPR scans: <strong>{s.alprEventsCount}</strong> ({s.alprAcceptanceRate}% ok)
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
                  {customKpis.map((card) => {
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

          // 3. PROFIT & REVENUE TREND
          if (w.id === 'profit_trend') {
            return (
              <Card key={w.id} className={spanClass}>
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <TrendingUp className="h-4 w-4 text-emerald-600" /> {w.title}
                    </CardTitle>
                    <CardDescription>{w.description}</CardDescription>
                  </div>
                  <div className="flex items-center">
                    {renderChartSwitcher(w)}
                    {renderEditControls(w, idx)}
                  </div>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={270}>
                    {w.chartType === 'bar' ? (
                      <BarChart data={data.timeSeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                        <XAxis dataKey="label" fontSize={11} stroke="hsl(var(--muted-foreground))" />
                        <YAxis fontSize={11} stroke="hsl(var(--muted-foreground))" />
                        <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="dispatchRevenue" name="Dispatch Fees (ETB)" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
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

          // 4. TERMINAL PROGRESS & PROFIT LEADERBOARD (CROSS-FILTERABLE)
          if (w.id === 'terminal_leaderboard') {
            return (
              <Card key={w.id} className={spanClass}>
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-primary" /> {w.title}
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
                            <TableHead className="text-right">Util %</TableHead>
                            <TableHead className="text-right">Compliance</TableHead>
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
                                <TableCell className="text-right font-mono text-xs">{t.utilizationPct}%</TableCell>
                                <TableCell className="text-right font-mono text-xs">{t.complianceRatePct}%</TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height={270}>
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

          // 5. ROUTE CORRIDOR PROFITABILITY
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

          // 6. PEAK HOURS OPERATIONAL LOAD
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
                        <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="checkIns" name="Gate Check-Ins" fill="#8b5cf6" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="dispatches" name="Dispatches Out" fill="#10b981" radius={[3, 3, 0, 0]} />
                      </BarChart>
                    ) : w.chartType === 'line' ? (
                      <LineChart data={data.peakHours}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                        <XAxis dataKey="hour" fontSize={10} stroke="hsl(var(--muted-foreground))" />
                        <YAxis fontSize={11} stroke="hsl(var(--muted-foreground))" />
                        <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Line type="monotone" dataKey="checkIns" name="Gate Check-Ins" stroke="#8b5cf6" strokeWidth={2} />
                        <Line type="monotone" dataKey="dispatches" name="Dispatches Out" stroke="#10b981" strokeWidth={2} />
                      </LineChart>
                    ) : (
                      <AreaChart data={data.peakHours}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                        <XAxis dataKey="hour" fontSize={10} stroke="hsl(var(--muted-foreground))" />
                        <YAxis fontSize={11} stroke="hsl(var(--muted-foreground))" />
                        <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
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

          // 7. FLEET TYPE & PAYMENT COLLECTION MIX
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

          // 8. DISPATCHER LEADERBOARD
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

          // 9. VIOLATIONS & PENALTY MIX
          if (w.id === 'violations_mix') {
            return (
              <Card key={w.id} className={spanClass}>
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-rose-500" /> {w.title}
                    </CardTitle>
                    <CardDescription>{w.description}</CardDescription>
                  </div>
                  <div className="flex items-center">
                    {renderChartSwitcher(w)}
                    {renderEditControls(w, idx)}
                  </div>
                </CardHeader>
                <CardContent>
                  {data.violationsByType.length === 0 ? (
                    <p className="py-10 text-center text-sm text-muted-foreground">Zero violations recorded in selected scope.</p>
                  ) : w.chartType === 'table' ? (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Violation Type</TableHead>
                          <TableHead className="text-right">Count</TableHead>
                          <TableHead className="text-right">Penalty Revenue (ETB)</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.violationsByType.map((v: ViolationMixItem) => (
                          <TableRow key={v.type}>
                            <TableCell className="text-xs font-medium">{v.type}</TableCell>
                            <TableCell className="text-right font-mono text-xs">{v.count}</TableCell>
                            <TableCell className="text-right font-mono text-xs font-bold text-amber-600">{fmtMoney(v.penaltyAmount)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  ) : (
                    <ResponsiveContainer width="100%" height={240}>
                      <BarChart data={data.violationsByType}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                        <XAxis dataKey="type" fontSize={10} />
                        <YAxis fontSize={11} />
                        <Tooltip />
                        <Bar dataKey="count" name="Incidents" fill="#ef4444" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>
            );
          }

          return null;
        })}
      </div>

      {/* Collapsible Live Operational Feed Section */}
      {legacyFeedSection && (
        <div className="space-y-3 pt-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowOpsFeeds((v) => !v)}
            className="text-xs"
          >
            {showOpsFeeds ? <EyeOff className="mr-1.5 h-3.5 w-3.5" /> : <Eye className="mr-1.5 h-3.5 w-3.5" />}
            {showOpsFeeds ? 'Hide Live Operational Feed Tables' : 'Show Live Operational Feed Tables (Dispatches, Violations, Audit & Overrides)'}
          </Button>
          {showOpsFeeds && legacyFeedSection}
        </div>
      )}

      {/* PowerBI Visual Customization Modal */}
      <Dialog open={customizeOpen} onOpenChange={setCustomizeOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-500" /> Customize PowerBI Workspace Visuals
            </DialogTitle>
            <DialogDescription>
              Dynamically toggle panels, switch chart formats, or reset to default Bureau layout.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
            {widgets.map((w, i) => (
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
              <Target className="h-5 w-5 text-emerald-600" /> Add Dynamic Bureau KPI Card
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
              <Select value={newKpiMetric} onValueChange={(v) => setNewKpiMetric(v as CustomMetricKey)}>
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(METRIC_LABELS) as CustomMetricKey[]).map((key) => (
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
                onChange={(e) => setNewKpiTitle(e.target.value)}
                placeholder="e.g. Megenagna Weekly Profit Target"
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Target Goal ({METRIC_LABELS[newKpiMetric].unit})</label>
              <Input
                type="number"
                value={newKpiTarget}
                onChange={(e) => setNewKpiTarget(e.target.value)}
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
