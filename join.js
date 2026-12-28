// 参加者の画面
{
const $ = id => document.getElementById(id), parts = ['load', 'msg', 'form', 'same', 'done', 'already'];
const only = id => { parts.forEach(p => $(p).hidden = p !== id); scrollTo(0, 0); };
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const device = store.get('jam.device') || (JamUI.uid() + JamUI.uid()); store.set('jam.device', device);
let me = null, get = null, busy = false;
const TEXT = { closed: 'いまは受付をしていません。', busy: '受付が混み合っています。1分ほど待って、もう一度押してください。', name: '名前を入れてください。', instrument: '楽器を選んでください。' };
const NET = '電波が弱いようです。もう一度押してください。';
const message = t => { $('msgT').textContent = t; only('msg'); };
function form() {
  let last = me; if (!last) try { last = JSON.parse(store.get('jam.last')); } catch {}
  $('name').value = last && last.name || ''; get = JamUI.instrumentPicker($('inst'), 'other', last && Array.isArray(last.instruments) ? last.instruments : []);
  $('send').textContent = me ? '直す' : '受付する'; $('err').textContent = ''; only('form');
}
function done(m) { me = m; store.set('jam.last', JSON.stringify({ name: m.name, instruments: m.instruments })); $('no').textContent = m.no; $('meN').textContent = m.name + 'さん'; $('meI').textContent = m.instruments.join('・'); only('done'); }
async function load() {
  only('load');
  try {
    const r = await jamCall('jam_me', { device });
    $('ev').textContent = r.event || '';
    if (!r.open) return message(TEXT.closed);
    r.me ? done(r.me) : form();
  } catch { message('つながりませんでした。電波を確かめてください。'); }
}
async function send(another) {
  if (busy) return; const name = JamUI.clean($('name').value), instruments = get();
  if (!name || !instruments.length) { $('err').textContent = !name ? TEXT.name : TEXT.instrument; return only('form'); }
  busy = true; $('send').disabled = $('sameNo').disabled = true; $('err').textContent = '';
  try {
    const r = await jamCall('jam_register', { device, name, instruments, another });
    if (r.ok) done(r.me);
    else if (r.code === 'same_name') { $('sameT').textContent = `「${name}」さんの受付がもうあります`; only('same'); }
    else if (r.code === 'closed') message(TEXT.closed);
    else { $('err').textContent = TEXT[r.code] || NET; only('form'); }
  } catch { $('err').textContent = NET; only('form'); }
  busy = false; $('send').disabled = $('sameNo').disabled = false;
}
$('form').onsubmit = e => { e.preventDefault(); send(false); };
$('sameNo').onclick = () => send(true); $('sameMe').onclick = () => only('already');
$('edit').onclick = form; $('again').onclick = load;
load();
}
