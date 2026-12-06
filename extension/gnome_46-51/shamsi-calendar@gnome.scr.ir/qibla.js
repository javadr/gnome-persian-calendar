// جهت قبله: زاویه‌ی ساعت‌گرد از شمال (درجه) از مختصات (عرض، طول) به‌سوی کعبه، روی دایره‌ی عظیمه
const KAABA = [21.4225, 39.8262];
const NAMES = ['شمال', 'شمال شرقی', 'شرق', 'جنوب شرقی', 'جنوب', 'جنوب غربی', 'غرب', 'شمال غربی'];
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];

export function qiblaBearing(lat, lng) {
  const r = Math.PI / 180;
  const dl = (KAABA[1] - lng) * r;
  const y = Math.sin(dl);
  const x = Math.cos(lat * r) * Math.tan(KAABA[0] * r) - Math.sin(lat * r) * Math.cos(dl);
  return (Math.atan2(y, x) / r + 360) % 360;
}

// «↙ جنوب غربی (۲۱۴°)»؛ ارقام لاتین، تبدیل به فارسی با فراخواننده
export function qiblaText(lat, lng) {
  const b = qiblaBearing(lat, lng);
  const i = Math.round(b / 45) % 8;
  return ARROWS[i] + ' ' + NAMES[i] + ' (' + Math.round(b) + '°)';
}
