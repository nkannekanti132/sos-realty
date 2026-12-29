#!/usr/bin/env node
/* Work hours log (Dec 29, 2026). Builds docs/work-log.json from the git history, for Admin → Work Hours.
   Run before each commit:  node tools/work-log.mjs
   Method (estimates, shown on the page):
   - Passive (build) time: commits by AI agents (Claude in this workspace, other Claude sessions, Cursor) grouped into
     work sessions: commits less than 45 minutes apart are one session; each session counts from 20 minutes before its
     first commit to its last commit. Work that ended without a commit (research, checks, answers) isn't counted, so
     this is a lower bound.
   - Active time: requests and reviews. Janardhan: 15 minutes per AI work session in this workspace (writing requests,
     reading replies, testing) + 5 minutes per pull request merged. Nikhil: 5 minutes per commit or merge + 15 minutes
     per Cursor session on a day he worked. Admins can replace any day's estimate with real minutes on the page.
   People are matched by git author: sabdul-7 = Claude in Janardhan's workspace; realtorjanardhan = Janardhan;
   "Kannekanti Nikhil" = Nikhil; "Claude" = other Claude sessions; "Cursor Agent" = Cursor. */
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const TZ_OFFSET_H = -8; // Pacific (standard time); the page is labelled "Pacific".
const GAP_MIN = 45, LEAD_MIN = 20;
const raw = execSync("git log --all --format=%an%x1f%aI%x1f%s", { encoding: 'utf8' }).trim().split('\n');
const ev = raw.map(l => { const [a, t, s] = l.split('\x1f'); return { a, t: new Date(t), s }; }).sort((x, y) => x.t - y.t);
const day = t => new Date(t.getTime() + TZ_OFFSET_H * 3600e3).toISOString().slice(0, 10);
const AI = { 'sabdul-7': 'workspace', Claude: 'other', 'Cursor Agent': 'cursor' };

const days = {};
const D = d => (days[d] ||= { date: d, passiveMin: 0, passiveOtherMin: 0, sessions: 0, otherSessions: 0, cursorSessions: 0, requests: 0, otherAiCommits: 0, janardhanMerges: 0, nikhilCommits: 0, nikhilMerges: 0, janardhanActiveMin: 0, nikhilActiveMin: 0, firstAt: null, lastAt: null });

// Sessions per agent kind.
for (const kind of ['workspace', 'other', 'cursor']) {
  let cur = null;
  const flush = () => { if (!cur) return; const d = D(day(cur.start)); const m = (cur.end - cur.start) / 60000 + LEAD_MIN;
    if (kind === 'workspace') { d.passiveMin += m; d.sessions++; } else { d.passiveOtherMin += m; kind === 'cursor' ? d.cursorSessions++ : d.otherSessions++; } };
  for (const e of ev.filter(e => AI[e.a] === kind)) {
    if (cur && (e.t - cur.end) / 60000 <= GAP_MIN) cur.end = e.t; else { flush(); cur = { start: e.t, end: e.t }; }
  }
  flush();
}
for (const e of ev) {
  const d = D(day(e.t));
  if (!d.firstAt || e.t < new Date(d.firstAt)) d.firstAt = e.t.toISOString();
  if (!d.lastAt || e.t > new Date(d.lastAt)) d.lastAt = e.t.toISOString();
  if (e.a === 'sabdul-7') d.requests++;
  else if (e.a === 'Claude' || e.a === 'Cursor Agent') d.otherAiCommits++;
  else if (e.a === 'realtorjanardhan') d.janardhanMerges++;
  else if (e.a === 'Kannekanti Nikhil') { d.nikhilCommits++; if (/^Merge pull request/.test(e.s)) d.nikhilMerges++; }
}
for (const d of Object.values(days)) {
  d.janardhanActiveMin = d.sessions * 15 + d.janardhanMerges * 5;
  d.nikhilActiveMin = d.nikhilCommits * 5 + (d.nikhilCommits ? d.cursorSessions * 15 : 0);
  for (const k of ['passiveMin', 'passiveOtherMin']) d[k] = Math.round(d[k]);
}
const list = Object.values(days).sort((a, b) => a.date.localeCompare(b.date));
writeFileSync(new URL('../docs/work-log.json', import.meta.url), JSON.stringify({
  generatedAt: new Date().toISOString(), timezone: 'Pacific', method: {
    passive: `AI commits grouped into sessions (gap under ${GAP_MIN} min), each from ${LEAD_MIN} min before its first commit to its last. A lower bound.`,
    janardhanActive: '15 min per AI work session in this workspace + 5 min per pull request merged (estimate).',
    nikhilActive: '5 min per commit or merge + 15 min per Cursor session on a day he worked (estimate).'
  }, days: list }, null, 1) + '\n');
console.log('work-log: ' + list.length + ' days, ' + (list.reduce((s, d) => s + d.passiveMin + d.passiveOtherMin, 0) / 60).toFixed(1) + ' h build');
