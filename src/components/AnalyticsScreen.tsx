import React, { useState, useMemo } from 'react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, 
  AreaChart, Area
} from 'recharts';
import { Job, Column } from '../types';
import {
  DEFAULT_COLUMNS,
  isOfferStatus,
  isClosedStatus,
  isInterviewStatus,
  isReferralOrLeadStatus,
  getActivePipelineColumns,
} from '../constants/columns';
import { motion } from 'motion/react';
import { 
  TrendingUp, Target, Award, Clock, 
  MapPin, Code2, Layers, CheckSquare, XCircle
} from 'lucide-react';

interface AnalyticsScreenProps {
  jobs: Job[];
  columns?: Column[];
  onUpdateJob?: (jobId: string, updates: Partial<Job>) => void;
}

export function parseJobDate(postedAt?: string): Date | null {
  if (!postedAt) return null;
  const parsed = new Date(postedAt);
  if (!isNaN(parsed.getTime())) {
    return parsed;
  }
  const now = new Date();
  const lower = postedAt.toLowerCase().trim();
  if (lower === 'just now' || lower.includes('minute') || lower.includes('hour') || lower === 'today') {
    return now;
  }
  if (lower === 'yesterday') {
    return new Date(now.getTime() - 24 * 60 * 60 * 1000);
  }
  const daysMatch = lower.match(/(\d+)\s*day/);
  if (daysMatch) {
    return new Date(now.getTime() - parseInt(daysMatch[1], 10) * 24 * 60 * 60 * 1000);
  }
  const weeksMatch = lower.match(/(\d+)\s*week/);
  if (weeksMatch) {
    return new Date(now.getTime() - parseInt(weeksMatch[1], 10) * 7 * 24 * 60 * 60 * 1000);
  }
  const monthsMatch = lower.match(/(\d+)\s*month/);
  if (monthsMatch) {
    return new Date(now.getTime() - parseInt(monthsMatch[1], 10) * 30 * 24 * 60 * 60 * 1000);
  }
  return null;
}

export default function AnalyticsScreen({ jobs, columns, onUpdateJob }: AnalyticsScreenProps) {
  const [weeklyGoal, setWeeklyGoal] = useState<number>(10);
  const [rejectionFilter, setRejectionFilter] = useState<'all' | 'untagged'>('all');
  const now = useMemo(() => new Date(), []);

  const activeColumns = useMemo(() => {
    return columns && columns.length > 0 ? columns : DEFAULT_COLUMNS;
  }, [columns]);

  const pipelineColumns = useMemo(() => {
    return getActivePipelineColumns(activeColumns);
  }, [activeColumns]);

  // Map column ID -> column title so custom-ID columns (e.g. col-xyz titled "Rejected") resolve accurately
  const columnTitleById = useMemo(() => {
    const map = new Map<string, string>();
    DEFAULT_COLUMNS.forEach(c => map.set(c.id, c.title));
    activeColumns.forEach(c => map.set(c.id, c.title));
    return map;
  }, [activeColumns]);

  const getColTitle = (status?: string) => (status ? columnTitleById.get(status) || '' : '');
  const resolveStageLabel = (stageId?: string) => (stageId ? columnTitleById.get(stageId) || stageId : '');

  // Real KPI calculations
  const totalApplications = jobs.length;

  const closedJobs = useMemo(
    () => jobs.filter(j => isClosedStatus(j.status, getColTitle(j.status))),
    [jobs, columnTitleById]
  );

  const activeJobs = useMemo(
    () => jobs.filter(j => !isClosedStatus(j.status, getColTitle(j.status))),
    [jobs, columnTitleById]
  );

  const activePipelineCount = activeJobs.length;
  const rejections = closedJobs.length;

  // Currently in an active interview stage (excludes rejected/closed)
  const activeInterviews = useMemo(() => {
    return activeJobs.filter(j => isInterviewStatus(j.status, getColTitle(j.status))).length;
  }, [activeJobs, columnTitleById]);

  const offers = useMemo(() => {
    return activeJobs.filter(j => isOfferStatus(j.status, getColTitle(j.status))).length;
  }, [activeJobs, columnTitleById]);

  // Total jobs that ever reached an interview (active, rejected after interview, stageHistory, or completed roadmap)
  const reachedInterviewCount = useMemo(() => {
    return jobs.filter(j => {
      const title = getColTitle(j.status);
      if (isInterviewStatus(j.status, title) || isOfferStatus(j.status, title)) return true;

      if (j.rejectedFromStage) {
        const rejTitle = getColTitle(j.rejectedFromStage);
        if (isInterviewStatus(j.rejectedFromStage, rejTitle) || isOfferStatus(j.rejectedFromStage, rejTitle)) {
          return true;
        }
      }

      if (Array.isArray(j.stageHistory)) {
        const hadInterview = j.stageHistory.some(stage => {
          const stTitle = getColTitle(stage);
          return isInterviewStatus(stage, stTitle) || isOfferStatus(stage, stTitle);
        });
        if (hadInterview) return true;
      }

      return j.roadmap?.some(r => isInterviewStatus(r.label) && r.status === 'completed');
    }).length;
  }, [jobs, columnTitleById]);

  const appliedCount = useMemo(() => {
    return jobs.filter(j => !isReferralOrLeadStatus(j.status, getColTitle(j.status))).length;
  }, [jobs, columnTitleById]);

  // Overall rates
  const interviewRate = appliedCount > 0
    ? Math.round((reachedInterviewCount / appliedCount) * 100)
    : 0;

  const offerRate = totalApplications > 0
    ? Math.round((offers / totalApplications) * 100)
    : 0;

  // Real Average Days in Pipeline (active jobs only)
  const avgDaysInPipeline = useMemo(() => {
    const activeWithDates = activeJobs
      .map(j => {
        const d = parseJobDate(j.postedAt);
        if (!d) return null;
        return Math.max(0, Math.round((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24)));
      })
      .filter((d): d is number => d !== null);

    if (activeWithDates.length === 0) return 0;
    return Math.round(activeWithDates.reduce((a, b) => a + b, 0) / activeWithDates.length);
  }, [activeJobs, now]);

  // Real Weekly Goal Metrics
  const { currentWeekly, weeklyDelta } = useMemo(() => {
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    const datedJobs = jobs.map(j => ({ job: j, date: parseJobDate(j.postedAt) }));
    const thisWeek = datedJobs.filter(({ date }) => date && date >= sevenDaysAgo).length;
    const lastWeek = datedJobs.filter(({ date }) => date && date >= fourteenDaysAgo && date < sevenDaysAgo).length;

    return {
      currentWeekly: thisWeek,
      weeklyDelta: thisWeek - lastWeek,
    };
  }, [jobs, now]);

  // Real Active Stage-by-Stage Breakdown (excludes Rejected / Closed / Archived)
  const stageData = useMemo(() => {
    const data = pipelineColumns.map(col => {
      const count = activeJobs.filter(j => j.status === col.id || j.status === col.title).length;
      return {
        stage: col.title,
        count,
        id: col.id,
      };
    });

    const knownIds = new Set(pipelineColumns.flatMap(c => [c.id, c.title]));
    const unmappedActiveJobs = activeJobs.filter(j => !knownIds.has(j.status));
    if (unmappedActiveJobs.length > 0) {
      const groups: Record<string, number> = {};
      unmappedActiveJobs.forEach(j => {
        groups[j.status] = (groups[j.status] || 0) + 1;
      });
      Object.entries(groups).forEach(([status, count]) => {
        data.push({ stage: status, count, id: status });
      });
    }

    return data;
  }, [pipelineColumns, activeJobs]);

  // Cumulative Stage Milestones Done across Active + Passed Through + Rejected After
  const stageMilestones = useMemo(() => {
    const matchesCol = (value: string | undefined, col: Column) =>
      Boolean(value && (value === col.id || value === col.title));

    return pipelineColumns.map(col => {
      let activeCount = 0;
      let rejectedAfterCount = 0;
      let passedCount = 0;
      const colTitleLower = col.title.toLowerCase();

      jobs.forEach(j => {
        const closed = isClosedStatus(j.status, getColTitle(j.status));
        if (!closed && matchesCol(j.status, col)) {
          activeCount++;
          return;
        }
        if (closed && matchesCol(j.rejectedFromStage, col)) {
          rejectedAfterCount++;
          return;
        }
        const inHistory = Array.isArray(j.stageHistory) && j.stageHistory.some(s => matchesCol(s, col));
        const inRoadmap = j.roadmap?.some(
          r => r.status === 'completed' && r.label.toLowerCase().includes(colTitleLower)
        );
        if (inHistory || inRoadmap) {
          passedCount++;
        }
      });

      return {
        id: col.id,
        title: col.title,
        total: activeCount + rejectedAfterCount + passedCount,
        activeCount,
        passedCount,
        rejectedAfterCount,
        isHighlight: isInterviewStatus(col.id, col.title) || isOfferStatus(col.id, col.title),
      };
    });
  }, [pipelineColumns, jobs, columnTitleById]);

  // Rejected / Archived breakdown by the last active stage reached
  const { rejectionStageData, untaggedClosedCount } = useMemo(() => {
    const countsByKey = new Map<string, { stage: string; count: number; id: string }>();
    pipelineColumns.forEach(col => {
      countsByKey.set(col.id, { stage: col.title, count: 0, id: col.id });
    });

    let untagged = 0;
    closedJobs.forEach(job => {
      const stageId = job.rejectedFromStage?.trim();
      if (!stageId) {
        untagged++;
        return;
      }
      const matchedCol = pipelineColumns.find(c => c.id === stageId || c.title === stageId);
      if (matchedCol) {
        countsByKey.get(matchedCol.id)!.count += 1;
      } else {
        const label = resolveStageLabel(stageId);
        const existing = countsByKey.get(stageId);
        if (existing) {
          existing.count += 1;
        } else {
          countsByKey.set(stageId, { stage: label, count: 1, id: stageId });
        }
      }
    });

    const data = Array.from(countsByKey.values()).filter(item => item.count > 0);
    if (untagged > 0) {
      data.push({ stage: 'Not specified', count: untagged, id: '__unspecified__' });
    }

    return { rejectionStageData: data, untaggedClosedCount: untagged };
  }, [closedJobs, pipelineColumns, columnTitleById]);

  const displayedClosedJobs = useMemo(() => {
    if (rejectionFilter === 'untagged' && untaggedClosedCount > 0) {
      return closedJobs.filter(j => !j.rejectedFromStage?.trim());
    }
    return closedJobs;
  }, [closedJobs, rejectionFilter, untaggedClosedCount]);

  const handleTagRejectedStage = (job: Job, stageId: string) => {
    if (!onUpdateJob) return;
    const history = Array.isArray(job.stageHistory) ? [...job.stageHistory] : [];
    if (stageId && !history.includes(stageId)) {
      history.push(stageId);
    }
    onUpdateJob(job.id, {
      rejectedFromStage: stageId,
      stageHistory: history,
    });
  };

  // Real Conversion Funnel
  const funnelSteps = useMemo(() => {
    const tracked = totalApplications;
    const applied = appliedCount;
    const reachedInterview = reachedInterviewCount;
    const receivedOffers = offers;

    return [
      {
        name: 'Tracked',
        description: 'All saved opportunities',
        count: tracked,
        rate: tracked > 0 ? 100 : 0,
        color: '#81ecff',
      },
      {
        name: 'Applied',
        description: 'Applications submitted',
        count: applied,
        rate: tracked > 0 ? Math.round((applied / tracked) * 100) : 0,
        color: '#b388ff',
      },
      {
        name: 'Interviewing',
        description: 'Screening & rounds reached',
        count: reachedInterview,
        rate: applied > 0 ? Math.round((reachedInterview / applied) * 100) : 0,
        color: '#ff80ab',
      },
      {
        name: 'Offers',
        description: 'Job offers received',
        count: receivedOffers,
        rate: reachedInterview > 0 ? Math.round((receivedOffers / reachedInterview) * 100) : 0,
        color: '#69f0ae',
      },
    ];
  }, [totalApplications, appliedCount, reachedInterviewCount, offers]);

  // Application Activity Timeline (Real weekly trend)
  const timelineData = useMemo(() => {
    const dated = jobs
      .map(j => ({ job: j, date: parseJobDate(j.postedAt) }))
      .filter((x): x is { job: Job; date: Date } => x.date !== null)
      .sort((a, b) => a.date.getTime() - b.date.getTime());

    if (dated.length === 0) return [];

    const dateMap: Record<string, { label: string; count: number }> = {};
    dated.forEach(({ date }) => {
      // Group by week (Monday start)
      const d = new Date(date);
      const day = d.getDay();
      const diff = d.getDate() - day + (day === 0 ? -6 : 1);
      const mon = new Date(d.setDate(diff));
      const key = mon.toISOString().slice(0, 10);
      const label = `${mon.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
      if (!dateMap[key]) {
        dateMap[key] = { label, count: 0 };
      }
      dateMap[key].count += 1;
    });

    return Object.keys(dateMap).sort().map(k => dateMap[k]);
  }, [jobs]);

  // Top Required Skills from real requirements
  const topSkills = useMemo(() => {
    const counts: Record<string, number> = {};
    jobs.forEach(j => {
      if (Array.isArray(j.requirements)) {
        j.requirements.forEach(req => {
          const clean = req.trim();
          if (clean) {
            counts[clean] = (counts[clean] || 0) + 1;
          }
        });
      }
    });

    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, count]) => ({
        name,
        count,
        percent: totalApplications > 0 ? Math.round((count / totalApplications) * 100) : 0,
      }));
  }, [jobs, totalApplications]);

  // Location / Work Model Distribution
  const workModelData = useMemo(() => {
    let remote = 0;
    let hybrid = 0;
    let onSite = 0;

    jobs.forEach(j => {
      const loc = (j.location || '').toLowerCase();
      if (loc.includes('remote')) {
        remote++;
      } else if (loc.includes('hybrid')) {
        hybrid++;
      } else {
        onSite++;
      }
    });

    const items = [
      { name: 'Remote', count: remote, color: '#81ecff' },
      { name: 'Hybrid', count: hybrid, color: '#b388ff' },
      { name: 'On-site', count: onSite, color: '#ffd740' },
    ].filter(item => item.count > 0);

    return items;
  }, [jobs]);

  if (totalApplications === 0) {
    return (
      <div className="flex-1 overflow-y-auto p-6 md:p-10 bg-surface custom-scrollbar">
        <div className="max-w-4xl mx-auto text-center py-16 space-y-6">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-surface-container-high border border-white/10 flex items-center justify-center text-primary">
            <Layers size={32} />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-on-surface">No Applications Tracked Yet</h1>
            <p className="text-on-surface-variant max-w-md mx-auto text-sm">
              Add your first job application using the "Add Job" button or load demo data in Settings to view real conversion rates, stage breakdowns, and weekly goal progress.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const progressPercent = Math.min(100, Math.round((currentWeekly / weeklyGoal) * 100));

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 bg-surface custom-scrollbar">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Header */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-on-surface tracking-tight">Search Analytics</h1>
            <p className="text-sm text-on-surface-variant">Real-time pipeline metrics, completed stages, and rejection insights.</p>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto bg-surface-container-low border border-white/5 px-3 py-1.5 rounded-xl">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-xs text-on-surface-variant font-medium">
              {totalApplications} {totalApplications === 1 ? 'application' : 'applications'} synced
            </span>
          </div>
        </header>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
          <KPICard 
            title="Total Applications" 
            value={totalApplications}
            subtitle={`${activePipelineCount} active · ${rejections} rejected / archived`}
            icon={<TrendingUp className="text-primary" size={20} />} 
            delay={0}
          />
          <KPICard 
            title="Active Interviews" 
            value={activeInterviews}
            subtitle={`${interviewRate}% reached interviews (${reachedInterviewCount} total)`}
            icon={<Target className="text-secondary" size={20} />} 
            delay={0.05}
          />
          <KPICard 
            title="Offers Received" 
            value={offers}
            subtitle={offers > 0 ? `${offerRate}% overall offer rate` : 'Final rounds pending'}
            icon={<Award className="text-emerald-400" size={20} />} 
            delay={0.1}
          />
          <KPICard 
            title="Avg. Days in Pipeline" 
            value={activePipelineCount > 0 ? (avgDaysInPipeline > 0 ? `${avgDaysInPipeline}d` : '<1d') : '—'}
            subtitle={`Across ${activePipelineCount} active (excl. rejected)`}
            icon={<Clock className="text-on-surface-variant" size={20} />} 
            delay={0.15}
          />
        </div>

        {/* Stage Activity & Milestones Done (Active + Rejected) */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.18 }}
          className="bg-surface-container-low border border-white/5 rounded-2xl p-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <div>
              <div className="flex items-center gap-2 mb-0.5">
                <CheckSquare size={16} className="text-primary" />
                <h3 className="text-xs font-bold uppercase tracking-widest text-on-surface-variant">
                  Stages &amp; Milestones Completed
                </h3>
              </div>
              <p className="text-xs text-on-surface-variant">
                Total applications that reached each stage across active pipeline, passed stages, and rejections.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
            {stageMilestones.map(milestone => (
              <div
                key={milestone.id}
                className={`rounded-xl p-3.5 border transition-colors ${
                  milestone.isHighlight
                    ? 'bg-surface-container-high/70 border-primary/15'
                    : 'bg-surface-container-high/40 border-white/5'
                }`}
              >
                <p className="text-[11px] font-semibold text-on-surface-variant truncate mb-1.5" title={milestone.title}>
                  {milestone.title}
                </p>
                <p className={`text-2xl font-extrabold tracking-tight ${milestone.isHighlight ? 'text-primary' : 'text-on-surface'}`}>
                  {milestone.total}
                </p>
                <div className="mt-2 pt-2 border-t border-white/5 space-y-0.5 text-[10px] text-on-surface-variant">
                  <div className="flex justify-between">
                    <span>Active</span>
                    <span className="font-semibold text-on-surface">{milestone.activeCount}</span>
                  </div>
                  {milestone.passedCount > 0 && (
                    <div className="flex justify-between">
                      <span>Passed</span>
                      <span className="font-semibold text-emerald-400">{milestone.passedCount}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>Rejected after</span>
                    <span className="font-semibold text-rose-400">{milestone.rejectedAfterCount}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Rejections by Last Stage Reached */}
        {rejections > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="bg-surface-container-low border border-white/5 rounded-2xl p-6"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <div className="flex items-center gap-2 mb-0.5">
                  <XCircle size={16} className="text-rose-400" />
                  <h3 className="text-xs font-bold uppercase tracking-widest text-on-surface-variant">
                    Rejections by Last Stage Reached
                  </h3>
                </div>
                <p className="text-xs text-on-surface-variant">
                  See after which stage each rejected or archived application ended. Moving an active job to Rejected/Archive records this automatically.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-semibold text-rose-400">
                  {rejections} rejected / archived
                </span>
                {untaggedClosedCount > 0 && (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-400/10 text-amber-300 border border-amber-400/20">
                    {untaggedClosedCount} untagged
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              {/* Rejection Stage Bar Chart */}
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={rejectionStageData} margin={{ top: 10, right: 10, left: -20, bottom: 25 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                    <XAxis
                      dataKey="stage"
                      axisLine={false}
                      tickLine={false}
                      interval={0}
                      angle={-20}
                      textAnchor="end"
                      tick={{ fill: '#8E9199', fontSize: 11 }}
                    />
                    <YAxis
                      allowDecimals={false}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#8E9199', fontSize: 11 }}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const item = payload[0].payload;
                        const pct = rejections > 0 ? Math.round((item.count / rejections) * 100) : 0;
                        return (
                          <div className="bg-[#1e1f22] border border-white/10 rounded-lg p-3 text-xs shadow-xl space-y-1">
                            <p className="font-bold text-white">{item.stage}</p>
                            <p className="text-rose-400 font-medium">
                              {item.count} {item.count === 1 ? 'rejection' : 'rejections'} ({pct}% of rejected)
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Bar
                      dataKey="count"
                      fill="#fb7185"
                      radius={[6, 6, 0, 0]}
                      barSize={32}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Interactive Rejected Applications List */}
              <div className="flex flex-col space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                    Tag Rejected Stage
                  </span>
                  {untaggedClosedCount > 0 && (
                    <div className="flex bg-surface-container-highest rounded-lg p-0.5 border border-white/5">
                      <button
                        type="button"
                        onClick={() => setRejectionFilter('all')}
                        className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider transition-colors ${
                          rejectionFilter === 'all' ? 'bg-primary/15 text-primary' : 'text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        All ({rejections})
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectionFilter('untagged')}
                        className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider transition-colors ${
                          rejectionFilter === 'untagged' ? 'bg-amber-400/15 text-amber-300' : 'text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        Untagged ({untaggedClosedCount})
                      </button>
                    </div>
                  )}
                </div>

                <div className="max-h-[225px] overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                  {displayedClosedJobs.map(job => (
                    <div
                      key={job.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-surface-container-high/50 border border-white/5 rounded-xl px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-on-surface truncate">{job.company}</p>
                        <p className="text-[11px] text-on-surface-variant truncate">{job.title}</p>
                      </div>
                      {onUpdateJob ? (
                        <select
                          aria-label={`Rejected after stage for ${job.company}`}
                          value={job.rejectedFromStage || ''}
                          onChange={(e) => handleTagRejectedStage(job, e.target.value)}
                          className={`bg-surface-container-low border rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary/50 shrink-0 sm:w-44 ${
                            job.rejectedFromStage
                              ? 'border-white/10 text-on-surface'
                              : 'border-amber-400/30 text-amber-300'
                          }`}
                        >
                          <option value="">Select stage...</option>
                          {pipelineColumns.map(col => (
                            <option key={col.id} value={col.id}>{col.title}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs text-on-surface-variant shrink-0">
                          {resolveStageLabel(job.rejectedFromStage) || 'Not specified'}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* Weekly Goal Progress */}
        <motion.div 
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.22 }}
          className="bg-surface-container-low border border-white/5 rounded-2xl p-6 md:p-7 shadow-lg"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <h3 className="text-xs font-bold uppercase tracking-widest text-on-surface-variant">Weekly Application Goal</h3>
                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                  Last 7 Days
                </span>
              </div>
              <p className="text-2xl font-bold text-on-surface">
                {currentWeekly} <span className="text-on-surface-variant text-base font-normal">/ {weeklyGoal} target</span>
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-on-surface-variant mr-1">Weekly Target:</span>
              {[5, 10, 15, 20].map(target => (
                <button
                  key={target}
                  onClick={() => setWeeklyGoal(target)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                    weeklyGoal === target
                      ? 'bg-primary text-on-primary shadow-sm'
                      : 'bg-surface-container-high text-on-surface-variant hover:text-on-surface hover:bg-surface-container-highest'
                  }`}
                >
                  {target}
                </button>
              ))}
            </div>
          </div>

          <div className="h-3 bg-surface-container-highest rounded-full overflow-hidden mb-3">
            <motion.div 
              initial={{ width: 0 }}
              animate={{ width: `${progressPercent}%` }}
              transition={{ duration: 0.8, ease: "easeOut" }}
              className="h-full bg-gradient-to-r from-primary to-secondary rounded-full"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between text-xs text-on-surface-variant gap-2">
            <p>
              {currentWeekly >= weeklyGoal ? (
                <span className="text-emerald-400 font-medium">
                  Goal reached! You submitted {currentWeekly} applications in the last 7 days.
                </span>
              ) : (
                <span>
                  Submit <strong className="text-on-surface">{weeklyGoal - currentWeekly} more</strong> {weeklyGoal - currentWeekly === 1 ? 'application' : 'applications'} to reach your goal.
                </span>
              )}
            </p>
            <div className="flex items-center gap-3">
              <span>{progressPercent}% completed</span>
              {weeklyDelta !== 0 && (
                <span className={`font-medium ${weeklyDelta > 0 ? 'text-emerald-400' : 'text-on-surface-variant'}`}>
                  {weeklyDelta > 0 ? `+${weeklyDelta}` : weeklyDelta} vs previous week
                </span>
              )}
            </div>
          </div>
        </motion.div>

        {/* Charts Grid: Pipeline by Stage & Conversion Funnel */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 md:gap-8">
          {/* Pipeline by Stage */}
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25 }}
            className="bg-surface-container-low border border-white/5 rounded-2xl p-6 flex flex-col"
          >
            <div className="flex items-center justify-between mb-6 gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-widest text-on-surface-variant">Active Pipeline Distribution</h3>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  {rejections > 0
                    ? `Active stages only (excludes ${rejections} rejected / archived)`
                    : 'Real job count in each active column'}
                </p>
              </div>
              <span className="text-xs font-semibold text-primary shrink-0">{activePipelineCount} active</span>
            </div>

            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stageData} margin={{ top: 10, right: 10, left: -20, bottom: 25 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                  <XAxis 
                    dataKey="stage" 
                    axisLine={false} 
                    tickLine={false} 
                    interval={0}
                    angle={-20}
                    textAnchor="end"
                    tick={{ fill: '#8E9199', fontSize: 11 }} 
                  />
                  <YAxis 
                    allowDecimals={false}
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fill: '#8E9199', fontSize: 11 }} 
                  />
                  <Tooltip 
                    cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const item = payload[0].payload;
                      const pct = activePipelineCount > 0 ? Math.round((item.count / activePipelineCount) * 100) : 0;
                      return (
                        <div className="bg-[#1e1f22] border border-white/10 rounded-lg p-3 text-xs shadow-xl space-y-1">
                          <p className="font-bold text-white">{item.stage}</p>
                          <p className="text-primary font-medium">{item.count} {item.count === 1 ? 'application' : 'applications'} ({pct}% of active)</p>
                        </div>
                      );
                    }}
                  />
                  <Bar 
                    dataKey="count" 
                    fill="#81ecff" 
                    radius={[6, 6, 0, 0]} 
                    barSize={32}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </motion.div>

          {/* Conversion Funnel */}
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="bg-surface-container-low border border-white/5 rounded-2xl p-6 flex flex-col justify-between"
          >
            <div className="mb-4">
              <h3 className="text-xs font-bold uppercase tracking-widest text-on-surface-variant">Conversion Funnel</h3>
              <p className="text-xs text-on-surface-variant mt-0.5">Progression through application milestones</p>
            </div>

            <div className="space-y-4 my-auto">
              {funnelSteps.map((step, idx) => (
                <div key={step.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-md bg-surface-container-high text-on-surface-variant font-bold flex items-center justify-center text-[10px]">
                        {idx + 1}
                      </span>
                      <span className="font-semibold text-on-surface">{step.name}</span>
                      <span className="text-[11px] text-on-surface-variant hidden sm:inline">({step.description})</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-on-surface">{step.count}</span>
                      <span className="text-[11px] font-medium text-on-surface-variant w-10 text-right">
                        {step.rate}%
                      </span>
                    </div>
                  </div>

                  <div className="h-2.5 bg-surface-container-highest rounded-full overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${totalApplications > 0 ? (step.count / totalApplications) * 100 : 0}%` }}
                      transition={{ duration: 0.6, delay: 0.1 * idx }}
                      style={{ backgroundColor: step.color }}
                      className="h-full rounded-full"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-white/5 text-[11px] text-on-surface-variant flex items-center justify-between">
              <span>Overall Offer Conversion</span>
              <span className="font-bold text-emerald-400">
                {totalApplications > 0 ? Math.round((offers / totalApplications) * 100) : 0}% of all tracked jobs
              </span>
            </div>
          </motion.div>
        </div>

        {/* Timeline & Secondary Insights */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 md:gap-8">
          {/* Application Momentum Timeline */}
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.35 }}
            className="lg:col-span-2 bg-surface-container-low border border-white/5 rounded-2xl p-6"
          >
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-widest text-on-surface-variant">Application Activity</h3>
                <p className="text-xs text-on-surface-variant mt-0.5">Timeline of applications added over time</p>
              </div>
            </div>

            {timelineData.length > 0 ? (
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timelineData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorCount" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#81ecff" stopOpacity={0.4}/>
                        <stop offset="95%" stopColor="#81ecff" stopOpacity={0.0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                    <XAxis 
                      dataKey="label" 
                      axisLine={false} 
                      tickLine={false} 
                      tick={{ fill: '#8E9199', fontSize: 11 }} 
                    />
                    <YAxis 
                      allowDecimals={false}
                      axisLine={false} 
                      tickLine={false} 
                      tick={{ fill: '#8E9199', fontSize: 11 }} 
                    />
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#1e1f22', borderColor: 'rgba(255,255,255,0.1)', borderRadius: '8px' }}
                      itemStyle={{ color: '#81ecff' }}
                    />
                    <Area 
                      type="monotone" 
                      dataKey="count" 
                      stroke="#81ecff" 
                      strokeWidth={2}
                      fillOpacity={1} 
                      fill="url(#colorCount)" 
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[220px] flex items-center justify-center text-xs text-on-surface-variant">
                No timestamps recorded on applications yet.
              </div>
            )}
          </motion.div>

          {/* Work Model Breakdown */}
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4 }}
            className="bg-surface-container-low border border-white/5 rounded-2xl p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center gap-2 mb-1">
                <MapPin size={16} className="text-primary" />
                <h3 className="text-xs font-bold uppercase tracking-widest text-on-surface-variant">Work Model</h3>
              </div>
              <p className="text-xs text-on-surface-variant mb-4">Remote, Hybrid, and On-site distribution</p>
            </div>

            <div className="space-y-3 my-auto">
              {workModelData.length > 0 ? (
                workModelData.map(item => {
                  const pct = totalApplications > 0 ? Math.round((item.count / totalApplications) * 100) : 0;
                  return (
                    <div key={item.name} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-on-surface font-medium">{item.name}</span>
                        <span className="text-on-surface-variant font-semibold">{item.count} ({pct}%)</span>
                      </div>
                      <div className="h-2 bg-surface-container-highest rounded-full overflow-hidden">
                        <div 
                          className="h-full rounded-full" 
                          style={{ width: `${pct}%`, backgroundColor: item.color }} 
                        />
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="text-xs text-on-surface-variant text-center py-4">No locations specified</p>
              )}
            </div>

            <div className="pt-4 border-t border-white/5 text-[11px] text-on-surface-variant">
              Based on location details in your applications
            </div>
          </motion.div>
        </div>

        {/* Top In-Demand Skills Across Pipeline */}
        {topSkills.length > 0 && (
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.45 }}
            className="bg-surface-container-low border border-white/5 rounded-2xl p-6"
          >
            <div className="flex items-center gap-2 mb-1">
              <Code2 size={16} className="text-secondary" />
              <h3 className="text-xs font-bold uppercase tracking-widest text-on-surface-variant">
                Top Skills in Your Pipeline
              </h3>
            </div>
            <p className="text-xs text-on-surface-variant mb-4">
              Most frequent requirements across your {totalApplications} tracked positions
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {topSkills.map((skill) => (
                <div 
                  key={skill.name}
                  className="bg-surface-container-high/60 border border-white/5 rounded-xl p-3 flex items-center justify-between"
                >
                  <div className="truncate mr-2">
                    <p className="text-xs font-semibold text-on-surface truncate" title={skill.name}>
                      {skill.name}
                    </p>
                    <p className="text-[10px] text-on-surface-variant">
                      {skill.percent}% of roles
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/10 text-primary shrink-0">
                    {skill.count}
                  </span>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </div>
    </div>
  );
}

function KPICard({ 
  title, 
  value, 
  subtitle, 
  icon, 
  delay 
}: { 
  title: string; 
  value: string | number; 
  subtitle?: string; 
  icon: React.ReactNode; 
  delay: number;
}) {
  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay }}
      className="bg-surface-container-low border border-white/5 p-5 md:p-6 rounded-2xl flex items-center gap-4 shadow-sm"
    >
      <div className="w-12 h-12 rounded-xl bg-surface-container-high border border-white/5 flex items-center justify-center shrink-0">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant truncate mb-1">
          {title}
        </p>
        <p className="text-2xl md:text-3xl font-extrabold text-on-surface tracking-tight">
          {value}
        </p>
        {subtitle && (
          <p className="text-[11px] text-on-surface-variant truncate mt-0.5">
            {subtitle}
          </p>
        )}
      </div>
    </motion.div>
  );
}
