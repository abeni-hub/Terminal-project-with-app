'use client';

import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/src/services/api';
import type { TvBoardData, TvTerminalStatus, TvHorizonComparison } from '@/src/types/dashboard';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LoadingSkeleton, ErrorState } from '@/src/components/states';
import {
  Tv, Maximize2, Minimize2, TrendingUp, TrendingDown, Building2,
  DollarSign, Bus, Users, ShieldCheck, Activity, RefreshCw, Play, Pause,
  ArrowUpRight, ArrowDownRight, Layers, Route as RouteIcon, Clock
} from 'lucide-react';
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from 'recharts';

type TvPeriod = 'daily' | 'weekly' | 'monthly' | 'yearly';
type TvTerminalOption = TvBoardData['terminals'][number];
type TvFleetItem = TvBoardData['fleetLoads'][number];
type TvRouteItem = TvBoardData['routeLoads'][number];

const TV_COLORS = ['#10b981', '#06b6d4', '#f59e0b', '#8b5cf6', '#ec4899'];

const fmtMoney = (n: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n || 0);

const fmtNum = (n: number) =>
  new Intl.NumberFormat('en-US').format(n || 0);

export default function TvDisplayPage() {
  // Default filter MUST be Daily
  const [period, setPeriod] = useState<TvPeriod>('daily');
  const [terminalId, setTerminalId] = useState<string>('ALL');
  const [isTvFullscreen, setIsTvFullscreen] = useState<boolean>(false);
  const [autoCycle, setAutoCycle] = useState<boolean>(false);
  const [clockText, setClockText] = useState<string>('');
  const [profitChartMode, setProfitChartMode] = useState<'area' | 'bar'>('area');
  const [loadChartMode, setLoadChartMode] = useState<'bar' | 'line'>('bar');

  const { data: rawData, isLoading, isError, refetch, isFetching } = useQuery<TvBoardData>({
    queryKey: ['planner-tv-board', { period, terminalId }],
    queryFn: () => api.dashboard.getTvBoard({ period, terminalId }),
    refetchInterval: 10000, // 10-second live TV polling
  });
  const data = rawData as TvBoardData | undefined;

  // Live Digital Broadcast Clock
  useEffect(() => {
    const updateClock = () => {
      setClockText(
        new Date().toLocaleString('en-US', {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    };
    updateClock();
    const t = setInterval(updateClock, 1000);
    return () => clearInterval(t);
  }, []);

  // Optional unattended TV slideshow across terminals every 18s
  useEffect(() => {
    if (!autoCycle || !data?.terminals?.length) return;
    const ids = ['ALL', ...data.terminals.map((t: TvTerminalOption) => t.id)];
    const timer = setInterval(() => {
      setTerminalId((prev: string) => {
        const idx = ids.indexOf(prev);
        return ids[(idx + 1) % ids.length];
      });
    }, 18000);
    return () => clearInterval(timer);
  }, [autoCycle, data?.terminals]);

  // Listen for Esc exiting browser fullscreen
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsTvFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleTvFullscreen = async () => {
    const next = !isTvFullscreen;
    setIsTvFullscreen(next);
    try {
      if (next && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else if (!next && document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen CSS overlay still applies even if OS blocks fullscreen
    }
  };

  if (isLoading && !data) {
    return (
      <div className="space-y-4">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  if (isError || !data) {
    return <ErrorState message="Failed to load Planner TV Command Board." onRetry={refetch} />;
  }

  const h = data.hero;

  const renderDeltaBadge = (delta: number, vsLabel: string) => {
    const positive = delta >= 0;
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
          positive
            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
            : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
        }`}
      >
        {positive ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
        {positive ? '+' : ''}
        {delta}% vs {vsLabel}
      </span>
    );
  };

  const containerClass = isTvFullscreen
    ? 'fixed inset-0 z-50 bg-slate-950 text-slate-50 overflow-y-auto p-5 md:p-6 space-y-5'
    : 'rounded-xl bg-slate-950 text-slate-50 p-4 md:p-6 space-y-5 border border-slate-800 shadow-2xl';

  return (
    <div className={containerClass}>
      {/* TV Broadcast Top Control Bar */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between border-b border-slate-800 pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
            <Tv className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl md:text-2xl font-extrabold tracking-tight text-white">
                AATO Transport Bureau • Live TV Command Board
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-0.5 text-xs font-bold text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
                LIVE 10s
              </span>
              <Badge className="bg-cyan-500/20 text-cyan-300 border-cyan-500/40 text-xs">
                {data.terminalName}
              </Badge>
            </div>
            <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-cyan-400" />
              <span className="font-mono">{clockText}</span>
              <span>•</span>
              <span>Showing {data.labels.current} vs {data.labels.previous}</span>
            </p>
          </div>
        </div>

        {/* TV Filters: Daily (Default), Weekly, Monthly, Yearly + Terminal + Fullscreen */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Period Filter Buttons (Daily Default) */}
          <div className="flex items-center rounded-lg bg-slate-900 border border-slate-800 p-1">
            {(
              [
                { id: 'daily', label: 'Daily' },
                { id: 'weekly', label: 'Weekly' },
                { id: 'monthly', label: 'Monthly' },
                { id: 'yearly', label: 'Yearly' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all ${
                  period === opt.id
                    ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/25'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Terminal Selector */}
          <div className="w-48">
            <Select value={terminalId} onValueChange={setTerminalId}>
              <SelectTrigger className="h-9 bg-slate-900 border-slate-700 text-slate-100 text-xs">
                <SelectValue placeholder="All Terminals" />
              </SelectTrigger>
              <SelectContent className="bg-slate-900 border-slate-700 text-slate-100">
                <SelectItem value="ALL">All Terminals ({data.terminals.length})</SelectItem>
                {data.terminals.map((t: TvTerminalOption) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name} ({t.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Auto-Cycle Slideshow Button */}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setAutoCycle((v: boolean) => !v)}
            className={`h-9 text-xs border-slate-700 ${
              autoCycle
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            {autoCycle ? <Pause className="mr-1.5 h-3.5 w-3.5" /> : <Play className="mr-1.5 h-3.5 w-3.5" />}
            {autoCycle ? 'Cycling ON' : 'Auto-Cycle'}
          </Button>

          <Button
            type="button"
            size="icon"
            variant="outline"
            onClick={() => refetch()}
            className="h-9 w-9 bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white"
            title="Refresh Now"
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin text-emerald-400' : ''}`} />
          </Button>

          {/* True Fullscreen TV Mode Button */}
          <Button
            type="button"
            size="sm"
            onClick={toggleTvFullscreen}
            className="h-9 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs"
          >
            {isTvFullscreen ? (
              <>
                <Minimize2 className="mr-1.5 h-4 w-4" /> Exit TV Mode
              </>
            ) : (
              <>
                <Maximize2 className="mr-1.5 h-4 w-4" /> Fullscreen TV
              </>
            )}
          </Button>
        </div>
      </div>

      {/* ROW 1: 4 Big TV Hero Cards with Historical Comparison Deltas */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="bg-slate-900/90 border-emerald-500/30 text-slate-50">
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-400 font-semibold">
              <span>{data.labels.current} Profit</span>
              <DollarSign className="h-5 w-5 text-emerald-400" />
            </div>
            <div className="text-3xl font-extrabold text-emerald-400 mt-2 tracking-tight">
              {fmtMoney(h.profit)} <span className="text-base font-semibold text-emerald-300/80">ETB</span>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              {renderDeltaBadge(h.profitDeltaPct, data.labels.previous)}
              <span className="text-xs text-slate-400">Prev: {fmtMoney(h.previousProfit)} ETB</span>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-slate-900/90 border-cyan-500/30 text-slate-50">
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-400 font-semibold">
              <span>Passenger Loads & Trips</span>
              <Users className="h-5 w-5 text-cyan-400" />
            </div>
            <div className="text-3xl font-extrabold text-cyan-400 mt-2 tracking-tight">
              {fmtNum(h.seatsMoved)} <span className="text-base font-semibold text-cyan-300/80">Seats</span>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              {renderDeltaBadge(h.loadsDeltaPct, data.labels.previous)}
              <span className="text-xs text-slate-400">{fmtNum(h.trips)} trips (Prev: {fmtNum(h.previousTrips)})</span>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-slate-900/90 border-amber-500/30 text-slate-50">
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-400 font-semibold">
              <span>Live Terminal Load</span>
              <Layers className="h-5 w-5 text-amber-400" />
            </div>
            <div className="text-3xl font-extrabold text-amber-400 mt-2 tracking-tight">
              {h.utilizationPct}% <span className="text-base font-semibold text-slate-300">({h.activeQueueCount}/{h.totalCapacity} bays)</span>
            </div>
            <div className="mt-3 space-y-1.5">
              <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    h.utilizationPct >= 85 ? 'bg-rose-500' : h.utilizationPct >= 50 ? 'bg-amber-400' : 'bg-emerald-400'
                  }`}
                  style={{ width: `${h.utilizationPct}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-400">
                {data.terminalStatuses.filter((t: TvTerminalStatus) => t.status === 'OPERATIONAL').length}/{data.terminalStatuses.length} Terminals Operational
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-slate-900/90 border-indigo-500/30 text-slate-50">
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-400 font-semibold">
              <span>Compliance & Safety</span>
              <ShieldCheck className="h-5 w-5 text-indigo-400" />
            </div>
            <div className="text-3xl font-extrabold text-indigo-400 mt-2 tracking-tight">
              {h.compliancePct}%
            </div>
            <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
              <span>{h.violations} violations in period</span>
              <Badge className="bg-indigo-500/20 text-indigo-300 border-indigo-500/30 text-[10px]">
                {h.tripsDeltaPct >= 0 ? `+${h.tripsDeltaPct}%` : `${h.tripsDeltaPct}%`} Trips Vol
              </Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ROW 2: Profit Trend Comparison & Loads Trend Comparison */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Profit Comparison Chart */}
        <Card className="bg-slate-900/90 border-slate-800 text-slate-50">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2 text-white">
                <TrendingUp className="h-5 w-5 text-emerald-400" /> Profit Trend: {data.labels.current} vs {data.labels.previous}
              </CardTitle>
              <CardDescription className="text-slate-400 text-xs">
                ETB revenue comparison across {period} intervals
              </CardDescription>
            </div>
            <div className="flex rounded-md bg-slate-800 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setProfitChartMode('area')}
                className={`px-2 py-1 rounded ${profitChartMode === 'area' ? 'bg-emerald-500 text-slate-950 font-bold' : 'text-slate-300'}`}
              >
                Area
              </button>
              <button
                type="button"
                onClick={() => setProfitChartMode('bar')}
                className={`px-2 py-1 rounded ${profitChartMode === 'bar' ? 'bg-emerald-500 text-slate-950 font-bold' : 'text-slate-300'}`}
              >
                Bar
              </button>
            </div>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={270}>
              {profitChartMode === 'bar' ? (
                <BarChart data={data.comparisonTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, color: '#f8fafc', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="currentProfit" name={`${data.labels.current} Profit (ETB)`} fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="previousProfit" name={`${data.labels.previous} Profit (ETB)`} fill="#475569" radius={[4, 4, 0, 0]} />
                </BarChart>
              ) : (
                <AreaChart data={data.comparisonTrend}>
                  <defs>
                    <linearGradient id="tvProfitCur" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.45} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, color: '#f8fafc', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="currentProfit" name={`${data.labels.current} Profit (ETB)`} stroke="#10b981" strokeWidth={2.5} fill="url(#tvProfitCur)" />
                  <Area type="monotone" dataKey="previousProfit" name={`${data.labels.previous} Profit (ETB)`} stroke="#38bdf8" strokeWidth={2} strokeDasharray="4 4" fill="transparent" />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Loads Comparison Chart */}
        <Card className="bg-slate-900/90 border-slate-800 text-slate-50">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2 text-white">
                <Bus className="h-5 w-5 text-cyan-400" /> Terminal Loads: {data.labels.current} vs {data.labels.previous}
              </CardTitle>
              <CardDescription className="text-slate-400 text-xs">
                Passenger seat capacity moved & dispatch load comparison
              </CardDescription>
            </div>
            <div className="flex rounded-md bg-slate-800 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setLoadChartMode('bar')}
                className={`px-2 py-1 rounded ${loadChartMode === 'bar' ? 'bg-cyan-500 text-slate-950 font-bold' : 'text-slate-300'}`}
              >
                Bar
              </button>
              <button
                type="button"
                onClick={() => setLoadChartMode('line')}
                className={`px-2 py-1 rounded ${loadChartMode === 'line' ? 'bg-cyan-500 text-slate-950 font-bold' : 'text-slate-300'}`}
              >
                Line
              </button>
            </div>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={270}>
              {loadChartMode === 'line' ? (
                <LineChart data={data.comparisonTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, color: '#f8fafc', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="currentLoads" name={`${data.labels.current} Seats`} stroke="#06b6d4" strokeWidth={2.5} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="previousLoads" name={`${data.labels.previous} Seats`} stroke="#f59e0b" strokeWidth={2} strokeDasharray="4 4" />
                </LineChart>
              ) : (
                <BarChart data={data.comparisonTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, color: '#f8fafc', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="currentLoads" name={`${data.labels.current} Seats`} fill="#06b6d4" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="previousLoads" name={`${data.labels.previous} Seats`} fill="#475569" radius={[4, 4, 0, 0]} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* ROW 3: Historical Multi-Horizon Benchmarks (Weeks, Months, Years) + Fleet & Route Loads */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Comparison vs Yesterday, Last Week, Last Month, Last Year */}
        <Card className="lg:col-span-7 bg-slate-900/90 border-slate-800 text-slate-50">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold flex items-center gap-2 text-white">
              <Activity className="h-5 w-5 text-amber-400" /> Historical Comparison: Days, Weeks, Months & Years
            </CardTitle>
            <CardDescription className="text-slate-400 text-xs">
              Side-by-side performance vs previous day, last week, last month, and last year
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {data.horizonComparisons.map((item: TvHorizonComparison) => {
              const up = item.profitDeltaPct >= 0;
              return (
                <div
                  key={item.horizon}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-300">{item.horizon}</span>
                    <span
                      className={`inline-flex items-center gap-0.5 text-xs font-bold ${
                        up ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {up ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                      {up ? '+' : ''}
                      {item.profitDeltaPct}%
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-xl font-extrabold text-white">{fmtMoney(item.currentProfit)} ETB</span>
                    <span className="text-xs text-slate-400">Prev: {fmtMoney(item.previousProfit)} ETB</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 border-t border-slate-800/80 pt-2">
                    <span>Trips: <strong className="text-slate-200">{fmtNum(item.currentTrips)}</strong> vs {fmtNum(item.previousTrips)}</span>
                    <span>Loads: <strong className="text-cyan-300">{fmtNum(item.currentLoads)}</strong> vs {fmtNum(item.previousLoads)}</span>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Fleet Load Mix + Top Corridor Loads */}
        <Card className="lg:col-span-5 bg-slate-900/90 border-slate-800 text-slate-50">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-bold flex items-center gap-2 text-white">
              <RouteIcon className="h-5 w-5 text-cyan-400" /> Loads by Fleet Type & Top Corridors
            </CardTitle>
            <CardDescription className="text-slate-400 text-xs">
              Passenger load share in {data.labels.current}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {data.fleetLoads.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">No fleet load data in selected window.</p>
            ) : (
              <ResponsiveContainer width="100%" height={165}>
                <PieChart>
                  <Pie data={data.fleetLoads} dataKey="seats" nameKey="type" cx="50%" cy="50%" innerRadius={40} outerRadius={66}>
                    {data.fleetLoads.map((_: TvFleetItem, i: number) => (
                      <Cell key={i} fill={TV_COLORS[i % TV_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, color: '#f8fafc', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            )}

            <div className="space-y-1.5 border-t border-slate-800 pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Top Route Loads</p>
              {data.routeLoads.length === 0 ? (
                <p className="text-xs text-slate-500">No route dispatches yet.</p>
              ) : (
                data.routeLoads.slice(0, 4).map((r: TvRouteItem) => (
                  <div key={r.route} className="flex items-center justify-between text-xs py-1">
                    <span className="truncate text-slate-200 max-w-[55%]">{r.route}</span>
                    <span className="font-mono text-cyan-300">{fmtNum(r.seats)} seats</span>
                    <span className="font-mono font-bold text-emerald-400">{fmtMoney(r.revenue)} ETB</span>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ROW 4: Live Terminal Status Broadcast Wall */}
      <Card className="bg-slate-900/90 border-slate-800 text-slate-50">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2 text-white">
                <Building2 className="h-5 w-5 text-emerald-400" /> Live Terminal Status & Load Wall
              </CardTitle>
              <CardDescription className="text-slate-400 text-xs">
                Real-time queue status, bay occupancy, load level & profit per terminal (click any terminal to focus TV)
              </CardDescription>
            </div>
            {terminalId !== 'ALL' && (
              <Button size="sm" variant="outline" onClick={() => setTerminalId('ALL')} className="h-7 text-xs bg-slate-800 border-slate-700 text-slate-200">
                Show All Terminals
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {data.terminalStatuses.map((t: TvTerminalStatus) => {
              const selected = terminalId === t.terminalId;
              const loadBadgeClass =
                t.loadLevel === 'CONGESTED'
                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                  : t.loadLevel === 'BUSY'
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
              return (
                <button
                  key={t.terminalId}
                  type="button"
                  onClick={() => setTerminalId(selected ? 'ALL' : t.terminalId)}
                  className={`text-left rounded-xl border p-4 transition-all ${
                    selected
                      ? 'bg-emerald-500/15 border-emerald-400 ring-1 ring-emerald-400'
                      : 'bg-slate-950/80 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm text-white">{t.name}</p>
                      <p className="text-[11px] font-mono text-slate-400">{t.code} • {t.status}</p>
                    </div>
                    <Badge className={`text-[10px] font-bold ${loadBadgeClass}`}>
                      {t.loadLevel}
                    </Badge>
                  </div>

                  {/* Bay Utilization Bar */}
                  <div className="mt-3 space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-300">
                      <span>Load: {t.waitingCount} wait / {t.loadingCount} bay</span>
                      <span className="font-mono font-bold">{t.utilizationPct}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          t.loadLevel === 'CONGESTED' ? 'bg-rose-500' : t.loadLevel === 'BUSY' ? 'bg-amber-400' : 'bg-emerald-400'
                        }`}
                        style={{ width: `${t.utilizationPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-800 pt-2.5 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-400 block">Period Profit</span>
                      <span className="font-mono font-bold text-emerald-400">{fmtMoney(t.profitPeriod)} ETB</span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-slate-400 block">Trips / Seats</span>
                      <span className="font-mono font-bold text-cyan-300">{t.dispatchesPeriod} / {fmtNum(t.seatsMovedPeriod)}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
