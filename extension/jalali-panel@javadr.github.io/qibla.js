// Qibla bearing: clockwise angle from north (degrees) from the (latitude, longitude) coordinates toward the Kaaba, along the great circle
const KAABA = [21.4225, 39.8262];
import { L } from './i18n.js';

const NAMES_EN = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const NAMES = ['شمال', 'شمال شرقی', 'شرق', 'جنوب شرقی', 'جنوب', 'جنوب غربی', 'غرب', 'شمال غربی'];
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];

export function qiblaBearing(lat, lng) {
  const r = Math.PI / 180;
  const dl = (KAABA[1] - lng) * r;
  const y = Math.sin(dl);
  const x = Math.cos(lat * r) * Math.tan(KAABA[0] * r) - Math.sin(lat * r) * Math.cos(dl);
  return (Math.atan2(y, x) / r + 360) % 360;
}

// e.g. "↙ southwest (214°)"; Latin digits, converted to Persian by the caller
export function qiblaText(lat, lng) {
  const b = qiblaBearing(lat, lng);
  const i = Math.round(b / 45) % 8;
  return ARROWS[i] + ' ' + (L.ui === 'en' ? NAMES_EN : NAMES)[i] + ' (' + Math.round(b) + '°)';
}
