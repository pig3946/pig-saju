// 교체 전(커밋 1) ↔ 후 전수 비교. node tools/compare_jie.js 교체전.html index.html [out.txt]
const fs = require('fs'), vm = require('vm');
const stub = new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : stub, apply: () => stub, set: () => true });
function load(file, expose) {
  const html = fs.readFileSync(file, 'utf8');
  const main = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).sort((a, b) => b.length - a.length)[0];
  const ctx = { document: stub, window: stub, localStorage: stub, navigator: stub, gtag() {}, console, Date, Math, setTimeout() {} };
  vm.createContext(ctx);
  vm.runInContext(main + `\n;globalThis.__api = {${expose}};`, ctx);
  return ctx.__api;
}
const [, , OLD, NEW, OUT] = process.argv;
const o = load(OLD, 'getSajuYear, getMonthJJ, getMonthCG, getDayPillar, getTermDate, getIpchunDate');
const n = load(NEW, 'getSajuYearMonth, getMonthCG, getDayPillar, JIE_MS, JIE_NAMES');
const CG = '갑을병정무기경신임계', JJ = '자축인묘진사오미신유술해';
const yp = sy => [((sy - 4) % 10 + 10) % 10, ((sy - 4) % 12 + 12) % 12];
const HN = ['자', '축', '인', '묘', '진', '사', '오', '미', '신', '유', '술', '해'];

// '절이 드는 날' 집합: 새 표의 절 날짜 + 그 절이 23시 이후면 다음 날(자시가 전날 23시부터라서)
const jieDay = {}, approxDay = {};
const key = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
for (const y in n.JIE_MS) n.JIE_MS[y].forEach((T, k) => {
  const t = new Date(T), nm = n.JIE_NAMES[k * 2], hm = t.toISOString().slice(11, 16);
  jieDay[key(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())] = `${nm} ${hm}`;
  if (t.getUTCHours() === 23) { const u = new Date(T + 3600e3); jieDay[key(u.getUTCFullYear(), u.getUTCMonth() + 1, u.getUTCDate())] = `${nm} 전날 ${hm}(자시)`; }
});
// 옛 계산이 경계로 쓰던 날(근사식 절 날짜, 입춘 표 날짜)
for (let y = 1939; y <= 2031; y++) {
  for (let qi = 0; qi < 24; qi += 2) { const t = o.getTermDate(y, qi); approxDay[key(t.getFullYear(), t.getMonth() + 1, t.getDate())] = 1; }
  if (y >= 1940 && y <= 2030) { const t = o.getIpchunDate(y); approxDay[key(y, 2, t.getDate())] = 1; }
}

const tk = (() => { const k = new Date(Date.now() + 9 * 3600e3); return [k.getUTCFullYear(), k.getUTCMonth() + 1, k.getUTCDate()]; })();
let days = 0, dayPillarDiff = 0, unexpected = 0, changedDays = 0;
const lines = [];
for (let t = Date.UTC(1940, 0, 1); ; t += 864e5) {
  const D = new Date(t), y = D.getUTCFullYear(), m = D.getUTCMonth() + 1, d = D.getUTCDate();
  if (y * 1e4 + m * 100 + d > tk[0] * 1e4 + tk[1] * 100 + tk[2]) break;
  days++;
  const osy = o.getSajuYear(y, m, d), [oyc, oyj] = yp(osy), omj = o.getMonthJJ(y, m, d), omc = o.getMonthCG(oyc, omj);
  const od = o.getDayPillar(y, m, d), nd = n.getDayPillar(y, m, d);
  if (od.cg !== nd.cg || od.jj !== nd.jj) dayPillarDiff++;
  const oldS = `${CG[oyc]}${JJ[oyj]}년 ${CG[omc]}${JJ[omj]}월`;
  const groups = [];
  let any = false;
  for (let h = -1; h < 12; h++) {
    const r = n.getSajuYearMonth(y, m, d, h), [yc, yj] = yp(r.sajuYear), mc = n.getMonthCG(yc, r.monthJj);
    const s = `${CG[yc]}${JJ[yj]}년 ${CG[mc]}${JJ[r.monthJj]}월` + (r.jie ? '(안내)' : '');
    if (s.replace('(안내)', '') !== oldS) any = true;
    const label = h < 0 ? '모름' : HN[h];
    const g = groups.length && groups[groups.length - 1];
    if (g && g.s === s && h > 0) g.to = label; else groups.push({ from: label, to: label, s });
  }
  if (!any) continue;
  changedDays++;
  const k = key(y, m, d), why = jieDay[k] || (approxDay[k] ? '근사식·옛 입춘표가 경계로 쓰던 날' : null);
  if (!why) unexpected++;
  lines.push(`${k}\t${why || '!! 예상 밖'}\t전: ${oldS}\t후: ` +
    groups.map(g => `${g.from === g.to ? g.from : g.from + '~' + g.to}→${g.s}`).join(' · '));
}
const head = [
  `# 절기 표 교체 전후 비교 (생성 ${new Date().toISOString().slice(0, 10)}, TZ=${process.env.TZ || 'system'})`,
  `# 범위 1940-01-01 ~ ${key(...tk)} · ${days}일 × 시간 13가지(모름 + 12시진)`,
  `# 일주가 달라진 날: ${dayPillarDiff} · 연주·월주가 달라진 날: ${changedDays} · 그중 절과 무관한 날: ${unexpected}`,
  `# 열: 날짜 / 까닭(새 표의 절입 시각, KST) / 교체 전 / 교체 후(시간별, '(안내)'=화면에 절기 안내 표시)`,
];
const out = head.concat(lines).join('\n') + '\n';
if (OUT) fs.writeFileSync(OUT, out);
console.log(head.join('\n'));
process.exit(dayPillarDiff || unexpected ? 1 : 0);
