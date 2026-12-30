#!/usr/bin/env node
/* Writes mk-cal-8f92a.ics (served at https://mapkoon.com/mk-cal-8f92a.ics, outside /admin/ so Cloudflare Access lets Google Calendar fetch it), the campaign reminders feed that Google Calendar subscribes to, from the launch plan in admin/index.html
   (launchPlan(): every week written there, so a week added later shows up the next time this runs) and its first Monday (ICS_START).
   One reminder per post of the plan, at the best time of its slot, Montréal time, each with a 15-minute pop-up:
     Tuesday 8:30 AM    📣 MapKoon Reddit Post (r/TeslaModel3)
     Thursday 7:30 PM   📄 MapKoon Facebook Page Post (FR/EN)
     Saturday 12:00 PM  ✅ Verify MapKoon Auto-Posts (TikTok / IG / X)
   UIDs stay the same from run to run (by week and day), so a calendar updates its events instead of adding copies, and the output
   only changes when the plan does (DTSTAMP stays as it was unless something else changed). The workflow calendar-ics.yml
   runs it after every push that changes admin/index.html.
   Usage: node scripts/generate-calendar-ics.mjs [--check]   (--check: exit 1 when mk-cal-8f92a.ics is not up to date) */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'admin', 'index.html'), OUT = join(ROOT, 'mk-cal-8f92a.ics');
const html = readFileSync(SRC, 'utf8');

/* the plan: the JSON array in launchPlan() */
const head = 'function launchPlan(){return ', a = html.indexOf(head), b = html.indexOf('].map(function(x){x.id=uid()', a);
if (a < 0 || b < 0) throw new Error('launchPlan() not found in admin/index.html');
const plan = JSON.parse(html.slice(a + head.length, b + 1));
const sm = /var ICS_START='(\d{4})-(\d{2})-(\d{2})'/.exec(html);
if (!sm) throw new Error("ICS_START='YYYY-MM-DD' not found in admin/index.html");
const start = new Date(Date.UTC(+sm[1], +sm[2] - 1, +sm[3]));
if (start.getUTCDay() !== 1) throw new Error('ICS_START must be a Monday');

const ADMIN = 'https://mapkoon.com/admin/';
const SLOTS = {
  1: { key: 'tue', h: 8, m: 30, len: 30, summary: '📣 MapKoon Reddit Post (r/TeslaModel3)',
       body: (x) => [`This week's post: ${x.title}`, '', 'Copy it in MK Admin (📣 Campaign → 📋 Copy Reddit), post it, then answer every comment the same day.', '',
         `MK Admin: ${ADMIN}#camp`, 'Post to r/TeslaModel3: https://www.reddit.com/r/TeslaModel3/submit',
         ...((x.pf || []).includes('rmy') ? ['Also fits r/TeslaModelY: https://www.reddit.com/r/TeslaModelY/submit'] : [])] },
  3: { key: 'thu', h: 19, m: 30, len: 30, summary: '📄 MapKoon Facebook Page Post (FR/EN)',
       body: (x) => [`This week's post: ${x.title}`, '',
         'Post on the MapKoon Facebook Page as the Page, audience Public (a post with the picture, or a Reel). Copy it in MK Admin (📣 Campaign → 📋 Copy FR + EN): French then English, the link and 5 hashtags included. Then answer every comment the same evening.', '',
         `MK Admin: ${ADMIN}#camp`] },
  5: { key: 'sat', h: 12, m: 0, len: 15, summary: '✅ Verify MapKoon Auto-Posts (TikTok / IG / X)',
       body: (x) => [`Today's video: ${x.title}`, '', '1-minute check: Buffer published it cleanly on TikTok, Instagram and X, then reply to the early comments.', '',
         `MK Admin: ${ADMIN}#camp`] },
};

/* text value escaping (RFC 5545 3.3.11) and folding at 75 octets, never inside a UTF-8 character */
const esc = (t) => String(t).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function fold(line) {
  const out = []; let cur = '', n = 0, lim = 75;
  for (const ch of line) { const len = Buffer.byteLength(ch); if (n + len > lim) { out.push(cur); cur = ' '; n = 1; lim = 75; } cur += ch; n += len; }
  out.push(cur); return out.join('\r\n');
}
const pad = (v) => String(v).padStart(2, '0');
const local = (d, h, m) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(h)}${pad(m)}00`;
const utc = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

const STAMP = '@@STAMP@@';

const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MapKoon//MK Admin campaign//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
  'X-WR-CALNAME:MapKoon Campaign', 'X-WR-CALDESC:MapKoon launch campaign reminders from MK Admin', 'X-WR-TIMEZONE:America/Toronto',
  'REFRESH-INTERVAL;VALUE=DURATION:PT12H', 'X-PUBLISHED-TTL:PT12H',
  'BEGIN:VTIMEZONE', 'TZID:America/Toronto',
  'BEGIN:DAYLIGHT', 'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0400', 'TZNAME:EDT', 'DTSTART:19700308T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:-0400', 'TZOFFSETTO:-0500', 'TZNAME:EST', 'DTSTART:19701101T020000', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU', 'END:STANDARD',
  'END:VTIMEZONE'];

const seen = new Set(), list = [];
for (const x of plan.slice().sort((p, q) => p.w - q.w || p.d - q.d)) {
  const s = SLOTS[x.d]; if (!s) continue;
  const id = `w${x.w}-${s.key}`; if (seen.has(id)) continue; seen.add(id);
  const day = new Date(start); day.setUTCDate(day.getUTCDate() + (x.w - 1) * 7 + x.d);
  const endMin = s.h * 60 + s.m + s.len;
  list.push(`week ${x.w} ${s.key} ${day.toISOString().slice(0, 10)}`);
  L.push('BEGIN:VEVENT', `UID:mapkoon-campaign-${id}@mapkoon.com`, `DTSTAMP:${STAMP}`, `LAST-MODIFIED:${STAMP}`,
    `DTSTART;TZID=America/Toronto:${local(day, s.h, s.m)}`, `DTEND;TZID=America/Toronto:${local(day, Math.floor(endMin / 60), endMin % 60)}`,
    `SUMMARY:${esc(s.summary)}`, `DESCRIPTION:${esc([`Week ${x.w} of the MapKoon campaign.`, ...s.body(x)].join('\n'))}`,
    `URL:${ADMIN}#camp`, 'TRANSP:TRANSPARENT', 'STATUS:CONFIRMED',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(s.summary)}`, 'TRIGGER:-PT15M', 'END:VALARM', 'END:VEVENT');
}
L.push('END:VCALENDAR');
const draft = L.map(fold).join('\r\n') + '\r\n';
/* the stamp: the one already in the file when nothing else changed (so a re-run changes nothing), else now */
const old = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '', oldStamp = (/^DTSTAMP:(\d{8}T\d{6}Z)\r?$/m.exec(old) || [])[1];
const unchanged = oldStamp && old.replace(/^(DTSTAMP|LAST-MODIFIED):\d{8}T\d{6}Z/gm, '$1:' + STAMP) === draft;
const ics = draft.split(STAMP).join(unchanged ? oldStamp : utc(new Date()));

if (process.argv.includes('--check')) {
  const same = !!unchanged;
  console.log(same ? 'mk-cal-8f92a.ics is up to date' : 'mk-cal-8f92a.ics is out of date: run node scripts/generate-calendar-ics.mjs');
  process.exit(same ? 0 : 1);
}
writeFileSync(OUT, ics);
console.log(`mk-cal-8f92a.ics: ${list.length} reminders from ${sm[0].slice(15, -1)}\n  ` + list.join('\n  '));
