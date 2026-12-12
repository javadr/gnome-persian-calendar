import Clutter from 'gi://Clutter';
import Cairo from 'gi://cairo';
import St from 'gi://St';

import { Str } from './otherFunctions.js';
import { T } from './i18n.js';

// Sun timeline: the whole day on one wave; day above the horizon (golden), night below it (indigo).
// Horizontal axis = 24 hours; in right-to-left, midnight is on the right.
const W = 330, H = 100, PAD = 12, HORIZON = 44, PEAK = 34, DEPTH = 26, AXIS_Y = 87;
const GOLD = '#ffc247', NIGHT = '#7f93ff', GREEN = '#3ddc97';

const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const clock = (min) => Str.numbersFormat(`${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(Math.round(min % 60)).padStart(2, '0')}`);
const hm = (min) => {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return Str.numbersFormat((h ? h + T(' ساعت') : '') + (h && m ? T(' و ') : '') + (m ? m + T(' دقیقه') : ''));
};

// Curve height (up = negative in cairo): during the day a half-sine above the horizon, at night a half-sine below it
const makeY = (a) => (t) => {
  if (t >= a.sunrise && t <= a.sunset) return HORIZON - PEAK * Math.sin(Math.PI * (t - a.sunrise) / (a.sunset - a.sunrise));
  const night = 1440 - (a.sunset - a.sunrise), u = t >= a.sunset ? t - a.sunset : t + 1440 - a.sunset;
  return HORIZON + DEPTH * Math.sin(Math.PI * u / night);
};

function draw(area, a, items, now, light, rtl) {
  const cr = area.get_context();
  const fx = (t) => PAD + (W - 2 * PAD) * (rtl ? 1 - t / 1440 : t / 1440);
  const y = makeY(a);
  const ink = light ? [0.1, 0.1, 0.12] : [0.93, 0.93, 0.95];

  // Curve segment from t0 to t1, with a gradient shade down to the horizon
  const seg = (t0, t1, color, up) => {
    const path = () => { cr.newPath(); for (let t = t0; t <= t1 + 0.1; t += 6) cr[t === t0 ? 'moveTo' : 'lineTo'](fx(Math.min(t, t1)), y(Math.min(t, t1))); };
    path(); cr.lineTo(fx(t1), HORIZON); cr.lineTo(fx(t0), HORIZON); cr.closePath();
    const g = new Cairo.LinearGradient(0, up ? HORIZON - PEAK : HORIZON + DEPTH, 0, HORIZON);
    g.addColorStopRGBA(0, ...rgb(color), light ? 0.34 : 0.28); g.addColorStopRGBA(1, ...rgb(color), 0);
    cr.setSource(g); cr.fill();
    path(); cr.setSourceRGBA(...rgb(color), up ? 1 : 0.85); cr.setLineWidth(2); cr.setLineCap(Cairo.LineCap.ROUND); cr.stroke();
  };
  seg(0, a.sunrise, NIGHT, false);
  seg(a.sunrise, a.sunset, GOLD, true);
  seg(a.sunset, 1440, NIGHT, false);

  // horizon
  cr.setSourceRGBA(...ink, 0.22); cr.setLineWidth(1);
  cr.moveTo(PAD, HORIZON + 0.5); cr.lineTo(W - PAD, HORIZON + 0.5); cr.stroke();

  // hour axis
  cr.setSourceRGBA(...ink, 0.18);
  for (const h of [0, 6, 12, 18, 24]) { cr.moveTo(fx(h * 60) + 0.5, AXIS_Y - 3); cr.lineTo(fx(h * 60) + 0.5, AXIS_Y); }
  cr.stroke();

  // A dot for each prayer time on the curve (past times dimmed)
  for (const it of items) {
    const t = it.minutes % 1440, past = now !== null && it.minutes <= now;
    cr.setSourceRGBA(...ink, past ? 0.35 : 0.85); cr.arc(fx(t), y(t), 2.6, 0, 2 * Math.PI); cr.fill();
  }

  // Now: guide line + sun (day) or moon (night) on the curve
  if (now !== null) {
    const t = now % 1440, x = fx(t), py = y(t), day = t >= a.sunrise && t <= a.sunset, c = rgb(day ? GOLD : NIGHT);
    cr.setSourceRGBA(...ink, 0.25); cr.setLineWidth(1); cr.setDash([2, 3], 0);
    cr.moveTo(x + 0.5, py); cr.lineTo(x + 0.5, AXIS_Y); cr.stroke(); cr.setDash([], 0);
    const g = new Cairo.RadialGradient(x, py, 2, x, py, 15);
    g.addColorStopRGBA(0, ...c, 0.55); g.addColorStopRGBA(1, ...c, 0);
    cr.setSource(g); cr.arc(x, py, 15, 0, 2 * Math.PI); cr.fill();
    cr.setSourceRGBA(...c, 1); cr.arc(x, py, 6, 0, 2 * Math.PI); cr.fill();
    if (!day) { cr.setSourceRGBA(light ? 1 : 0.08, light ? 1 : 0.1, light ? 1 : 0.2, 1); cr.arc(x + 2.6, py - 1.8, 5, 0, 2 * Math.PI); cr.fill(); } // crescent
  }
  cr.$dispose();
}

// items = [{ name, minutes, timeStr, extra? }]; extra = the "precaution" time when it differs from the main time
export function buildSunTimeline({ items, anchors: a, now, light, rtl = true, chipsPerRow = 3 }) {
  const ink = light ? '#1a1a1e' : '#eeeef2', mute = light ? '#6b6b73' : '#9a9aa4', green = light ? '#0f8a56' : GREEN;
  const box = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true, style: 'spacing: 6px; padding: 2px 0;' });

  const stage = new St.Widget({ layout_manager: new Clutter.FixedLayout(), width: W, height: H, x_align: Clutter.ActorAlign.CENTER });
  const area = new St.DrawingArea({ width: W, height: H });
  area.connect('repaint', () => draw(area, a, items, now, light, rtl));
  stage.add_child(area);
  const fx = (t) => PAD + (W - 2 * PAD) * (rtl ? 1 - t / 1440 : t / 1440);
  const place = (text, t, top, color, bold = false) => {
    // Labels can't be measured before they are on stage, so use a fixed-width box and align the text in it
    const w = 60;
    const x = Math.min(W - w, Math.max(0, fx(t) - w / 2));
    const align = x === 0 ? 'left' : x === W - w ? 'right' : 'center';
    const l = new St.Label({ text, width: w, style: `font-size: 10px; text-align: ${align}; color: ${color};${bold ? ' font-weight: bold;' : ''}` });
    l.set_position(x, top);
    stage.add_child(l);
  };
  for (const h of [0, 6, 12, 18, 24]) place(Str.numbersFormat(String(h % 24)), h * 60, AXIS_Y + 1, mute);
  place('☀ ' + clock(a.sunrise), a.sunrise, HORIZON - 24, mute);
  place(clock(a.sunset) + ' ☀', a.sunset, HORIZON - 24, mute);
  box.add_child(stage);

  // Summary: day length and the next Azan (after the last time, tomorrow's first)
  const next = now === null ? null : (items.find((i) => i.minutes > now) ?? items[0]);
  const wait = next && (next.minutes > now ? next.minutes - now : next.minutes + 1440 - now);
  const info = new St.BoxLayout({ x_expand: true, style: 'padding: 0 6px; spacing: 12px;' });
  const l1 = new St.Label({ text: T('طول روز ') + hm(a.sunset - a.sunrise), x_expand: true, style: `font-size: 11px; color: ${mute};` });
  const l2 = new St.Label({ text: next ? next.name + ' · ' + hm(wait) + T(' دیگر') : '', style: `font-size: 11px; font-weight: bold; color: ${GOLD};` });
  info.add_child(rtl ? l2 : l1); info.add_child(rtl ? l1 : l2);
  box.add_child(info);

  // Compact chips: name, time, and the "precaution" time beside it (green)
  const cw = Math.floor((W - 2 * 6) / chipsPerRow);
  for (let i = 0; i < items.length; i += chipsPerRow) {
    const row = new St.BoxLayout({ x_align: Clutter.ActorAlign.CENTER, style: 'spacing: 5px;' });
    const chips = items.slice(i, i + chipsPerRow).map((it) => {
      const past = now !== null && it.minutes <= now, isNext = it === next;
      const chip = new St.BoxLayout({
        orientation: Clutter.Orientation.VERTICAL, width: cw,
        style: `padding: 3px 2px; border-radius: 9px; background-color: ${isNext ? 'rgba(255,194,71,0.16)' : (light ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)')};` +
          ` border: 1px solid ${isNext ? GOLD : 'transparent'};` + (past ? ' opacity: 150;' : '')
      });
      chip.add_child(new St.Label({ text: it.name, x_align: Clutter.ActorAlign.CENTER, style: `font-size: 10px; color: ${mute};` }));
      const line = new St.BoxLayout({ x_align: Clutter.ActorAlign.CENTER, style: 'spacing: 5px;' });
      line.add_child(new St.Label({ text: Str.numbersFormat(it.timeStr), style: `font-size: 13px; font-weight: bold; color: ${isNext ? GOLD : ink};` }));
      if (it.extra) line.add_child(new St.Label({ text: Str.numbersFormat(it.extra), y_align: Clutter.ActorAlign.CENTER, style: `font-size: 10px; color: ${green};` }));
      chip.add_child(line);
      return chip;
    });
    const spacers = Array.from({ length: chipsPerRow - chips.length }, () => new St.Widget({ width: cw }));
    (rtl ? [...spacers, ...chips.reverse()] : [...chips, ...spacers]).forEach((c) => row.add_child(c));
    box.add_child(row);
  }
  return box;
}
