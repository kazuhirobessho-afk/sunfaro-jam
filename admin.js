// 管理者の画面：入口（専用リンク）と、保存先とのやりとり
{
const $ = id => document.getElementById(id);
const home = new URL('./', location.href).href; // 参加者の受付の住所（QRの中身）。どの置き場所でも合う
const ls = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
let token = ls.get('jam.token'), eventId = ls.get('jam.adminEvent'), fn = null, started = false, seq = 0, shown = '', timer = 0;
// 管理者の専用リンク（/admin#s=鍵）。鍵は住所に残す：ブックマークやホーム画面から開いても入れるように
const key = (/^#[sk]=([\w-]{20,})$/.exec(location.hash) || [])[1];
const MSG = { gone: 'その人はもう名簿にいません。', played: 'セッションに参加した人は消せません。', event: 'この日の名簿は、もうありません。', name: '名前と楽器を入れてください。' };

function gate(text, retry) { clearInterval(timer); $('root').hidden = true; $('gate').hidden = false; $('gText').textContent = text; $('gGo').hidden = !retry; }
let entering = false;
async function enter() {
  if (!key) return gate('管理者の専用リンクから開いてください。');
  if (entering) return; entering = true; gate('開いています…');
  try {
    const r = await jamCall('jam_admin_login', { passcode: key });
    if (r.ok) { token = r.token; ls.set('jam.token', token); open(); }
    else gate(r.code === 'wait' ? 'いまは入れません。10分ほど待って、もう一度押してください。' : 'このリンクは使えなくなっています。新しいリンクで開いてください。', r.code === 'wait');
  } catch (e) { gate(/^http/.test(e && e.message) ? 'アプリの側で問題が起きています。もう一度押してもだめなら、Claudeに知らせてください。' : '電波が弱いようです。もう一度押してください。', true); }
  entering = false;
}
$('gGo').onclick = enter;

const take = s => { eventId = s.eventId; ls.set('jam.adminEvent', eventId); const k = JSON.stringify(s); if (k !== shown) { shown = k; fn && fn(s); } else fn && fn(null); };
let doing = 0, taken = 0;
async function act(action, arg = {}) { // 操作。新しい操作の結果を、古い結果で上書きしない
  const mine = ++seq; doing++;
  try {
    const r = await call(action, { eventId, ...arg });
    if (mine > taken) { taken = mine; take(r.state); }
  } finally { doing--; }
}
async function call(action, arg) {
  const r = await jamCall('jam_admin', { token, action, arg });
  if (r.ok) return r;
  if (r.code === 'auth') { token = null; ls.set('jam.token', null); enter(); }
  throw { userMessage: MSG[r.code] };
}
const poll = async () => { // 4秒ごとに新しい受付を取りに行く
  if (document.hidden || !token || doing) return; const at = seq;
  try { const r = await call('state', { eventId }); if (at === seq) take(r.state); }
  catch { if (token && fn) fn(null, 'つながりません。表示が古いことがあります。自動でつなぎ直します。'); }
};
const uuid = () => { const h = JamUI.uid() + JamUI.uid(); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; };
let newEvent = null;
const store = {
  subscribe(f) { fn = f; poll(); },
  async createEvent(name) { newEvent = newEvent || uuid(); await act('createEvent', { newId: newEvent, name }); newEvent = null; },
  selectEvent: id => act('state', { eventId: id }).catch(() => fn(null, 'つながりませんでした。もう一度選んでください。')),
  async deleteEvent(id) { const now = eventId; await act('deleteEvent', { eventId: id }); if (now !== id) await store.selectEvent(now); },
  addPerson: p => act('addPerson', p), updatePerson: (id, p) => act('updatePerson', { id, ...p }), removePerson: id => act('removePerson', { id }),
  startRound: (id, members) => act('startRound', { id, members }), undoRound: id => act('undoRound', { id }), setOpen: open => act('setOpen', { open }),
};
const qrSvg = () => { const q = qrcode(0, 'M'); q.addData(home); q.make(); return q.createSvgTag({ cellSize: 8, margin: 32, scalable: true }); };
function open() {
  $('gate').hidden = true; $('root').hidden = false;
  if (!started) { started = true; JamUI.start($('root'), store, { qr: { url: home, svg: qrSvg } }); document.addEventListener('visibilitychange', poll); }
  else { shown = ''; poll(); }
  clearInterval(timer); timer = setInterval(poll, 4000);
}
token ? open() : enter();
}
