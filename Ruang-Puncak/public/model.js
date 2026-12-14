export const day = n => new Date(n).toISOString().slice(0,10);
export const plus = (s,n) => day(Date.parse(s)+n*86400000);
export const valid = s => typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && day(Date.parse(s))===s;
const dateFormat = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'});
export const today = () => {
  const parts=Object.fromEntries(dateFormat.formatToParts(new Date()).map(({type,value})=>[type,value]));
  return [parts.year,parts.month,parts.day].join('-');
};
export const nights = (a,b) => valid(a)&&valid(b)&&a<b&&b<=plus(a,365) ? Array.from({length:(Date.parse(b)-Date.parse(a))/86400000},(_,i)=>plus(a,i)) : [];
export const blocked = (v,d) => v.blocks.some(b=>b.start<=d&&d<b.end);
export const rate = (v,d) => v.rates[d] ?? ([5,6].includes(new Date(d).getUTCDay())?v.weekend:v.base);
export const quote = (v,a,b) => {
  const ds=nights(a,b);
  if(!ds.length||a<today()||ds.some(d=>blocked(v,d))) return null;
  const rows=ds.map(d=>[d,rate(v,d)]);
  return {rows,total:rows.reduce((total,r)=>total+r[1],0)};
};
