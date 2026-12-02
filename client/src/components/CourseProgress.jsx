import { useState } from 'react';
import { formatDate } from '../lib/api';

function courseProgress(item, now) {
  const start = new Date(item.enrolled_at).getTime();
  const end = item.completion_at ? new Date(item.completion_at).getTime()
    : item.end_date ? new Date(`${item.end_date}T23:59:00`).getTime() : NaN;
  const timeline = Number.isFinite(end) && end > start
    ? Math.max(0, Math.min(100, ((now - start) / (end - start)) * 100))
    : item.enrollment_status === 'completed' ? 100 : 0;
  const assignments = Number(item.assignment_total) > 0
    ? (Number(item.assignments_submitted || 0) / Number(item.assignment_total)) * 100 : null;
  const streams = Number(item.stream_total) > 0
    ? (Number(item.streams_attended || 0) / Number(item.stream_total)) * 100 : null;
  const metrics = [{ value: timeline, weight: 40 }];
  if (assignments !== null) metrics.push({ value: assignments, weight: 40 });
  if (streams !== null) metrics.push({ value: streams, weight: 20 });
  const totalWeight = metrics.reduce((sum, metric) => sum + metric.weight, 0);
  const percent = Math.round(metrics.reduce((sum, metric) => sum + metric.value * metric.weight, 0) / totalWeight);
  return { percent, timeline: Math.round(timeline), assignments, streams };
}

export default function CourseProgress({ item, compact = false }) {
  const [now] = useState(() => Date.now());
  const progress = courseProgress(item, now);
  return <section className={`course-progress${compact ? ' compact' : ''}`}>
    <div className="course-progress-heading"><strong>Course progress</strong><b>{progress.percent}%</b></div>
    <div className="course-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={progress.percent}>
      <span style={{ width: `${progress.percent}%` }} />
    </div>
    <div className="course-progress-meta"><span>Course starts {formatDate(item.start_date || item.enrolled_at)}</span>
      <span>{item.end_date ? `Ends ${formatDate(item.end_date)}` : item.completion_at ? `Completes ${formatDate(item.completion_at)}` : 'Completion date not set'}</span></div>
    {!compact && <div className="course-progress-breakdown">
      <span>Timeline {progress.timeline}%</span>
      <span>Assignments {progress.assignments === null ? 'N/A' : `${Math.round(progress.assignments)}%`} ({item.assignments_submitted || 0}/{item.assignment_total || 0})</span>
      <span>Live classes {progress.streams === null ? 'N/A' : `${Math.round(progress.streams)}%`} ({item.streams_attended || 0}/{item.stream_total || 0})</span>
    </div>}
  </section>;
}
