// 管理者の画面。保存先（store）を差し替えて、試作版と公開版の両方で使う。
// store: { subscribe(fn), createEvent(name), selectEvent(id), deleteEvent(id), addPerson(p), updatePerson(id,p),
//          removePerson(id), startRound(rid, memberIds), undoRound(rid), setOpen?(bool) }
// state: { ready, events:[{id,name}], eventId, open?, people:[{id,no,name,instruments,left}], rounds:[{id,at,members}] }
{
const INST = ['ボーカル','ピアノ','ギター','ベース','ドラム','サックス','トランペット','トロンボーン','パーカッション'];
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e[k] = v;
    else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v);
  }
  e.append(...kids.filter(k => k != null));
  return e;
};
const uid = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
const clean = s => String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim();
const hhmm = iso => new Date(iso).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tokyo' });
const today = () => new Date().toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric', timeZone: 'Asia/Tokyo' });

// 楽器を選ぶ部品（参加者の画面でも使う）
function instrumentPicker(host, id, initial = []) {
  const on = new Set(initial.filter(x => INST.includes(x)));
  const chips = h('div', { class: 'chips' });
  for (const name of INST) {
    const b = h('button', { type: 'button', 'aria-pressed': String(on.has(name)) }, name);
    b.onclick = () => { on.has(name) ? on.delete(name) : on.add(name); b.setAttribute('aria-pressed', String(on.has(name))); };
    chips.append(b);
  }
  const other = h('input', { type: 'text', id, maxlength: '20', autocomplete: 'off', placeholder: '例：フルート' });
  other.value = initial.filter(x => !INST.includes(x)).join('、');
  host.replaceChildren(h('div', { class: 'lb' }, '楽器（いくつでも）'), chips, h('label', { for: id, style: 'margin-top:14px' }, 'ほかの楽器', other));
  return () => [...INST.filter(n => on.has(n)), ...clean(other.value).split(/[、,，・\/]/).map(clean).filter(Boolean)].filter((x, i, a) => a.indexOf(x) === i).slice(0, 6);
}

const SHELL = `
<div class="warn" id="warn" role="status" hidden><div class="wrap" id="warnText"></div></div>
<div id="load" class="wrap first"><p>読み込んでいます…</p></div>
<div id="none" class="wrap first" hidden>
  <h1>ジャムセッション</h1>
  <p>開催日ごとに名簿を分けます。最初に、今日の名前を付けてください。</p>
  <form id="firstForm" class="first" style="padding:0">
    <label for="firstName">開催の名前<input type="text" id="firstName" maxlength="40" autocomplete="off"></label>
    <button class="main" type="submit">名簿を作る</button>
  </form>
</div>
<div id="app" hidden>
  <header class="top"><div class="wrap">
    <div class="row"><button class="evt" id="evt"><span id="evtName"></span><small>別の日に切り替える</small></button><button class="qrb" id="qrb" hidden>QRコード</button></div>
    <div class="nums"><div><b id="nP">0</b><span>人が参加</span></div><div><b id="nR">0</b><span>回セッション</span></div></div>
  </div></header>
  <div class="tabs" role="tablist"><button role="tab" id="tabList">参加者</button><button role="tab" id="tabLog">回数と記録</button></div>
  <main class="wrap pad">
    <section id="list">
      <div class="now" id="now" hidden><div><h2 id="nowH"></h2><p id="nowP"></p></div><button class="plain" id="nowUndo">取り消す</button></div>
      <div class="seg" id="seg"><button data-s="few">回数が少ない順</button><button data-s="inst">楽器ごと</button><button data-s="no">受付順</button></div>
      <p class="empty" id="empty" hidden></p>
      <div id="people"></div>
      <button class="add" id="add">参加者を手で足す</button>
    </section>
    <section id="log" hidden>
      <h2 class="sec">参加回数</h2><div id="counts"></div>
      <h2 class="sec">セッションの記録</h2><div id="rounds"></div>
    </section>
  </main>
  <div class="bar" id="bar"><div class="wrap">
    <div class="who" id="who" hidden><span id="whoT"></span><button id="clear">選び直す</button></div>
    <button class="go" id="go" disabled>名前を押して選ぶ</button>
  </div></div>
</div>
<div class="toast" id="toast" role="status" hidden></div>
<dialog id="dPerson"><form id="fPerson" novalidate>
  <h2 id="pTitle"></h2>
  <label for="pName">名前<input type="text" id="pName" maxlength="30" autocomplete="off"></label>
  <div id="pInst"></div>
  <p class="err" id="pErr" role="alert"></p>
  <button class="main" type="submit">保存する</button>
  <div class="two"><button class="plain" type="button" id="pLeft">帰った人にする</button><button class="plain danger" type="button" id="pDel">名簿から消す</button></div>
  <button class="plain wide" type="button" data-close>閉じる</button>
</form></dialog>
<dialog id="dEvents"><div class="in">
  <h2>開催日を選ぶ</h2><div id="evList"></div>
  <form id="fEvent" style="padding:0"><label for="evNew">新しい開催の名前<input type="text" id="evNew" maxlength="40" autocomplete="off"></label><button class="main" type="submit">新しい名簿を作る</button></form>
  <button class="plain wide" type="button" data-close>閉じる</button>
</div></dialog>
<dialog id="dAsk"><div class="in"><h2 id="askT"></h2><p id="askP"></p><button class="main" id="askYes"></button><button class="plain wide" id="askNo">やめる</button></div></dialog>
<dialog id="dQr"><div class="in">
  <h2>スマホで読み取って受付</h2><div class="qr" id="qrBox"></div><p id="qrUrl" style="text-align:center;font-weight:700"></p>
  <div class="sw"><b id="openT"></b><button class="plain" type="button" id="openB"></button></div>
  <button class="plain wide" type="button" data-close>閉じる</button>
</div></dialog>`;

function start(root, store, opts = {}) {
  root.innerHTML = SHELL; // 決まった文だけ。人が入れた文字はすべて文字として入れる
  const $ = id => document.getElementById(id);
  let st = null, sel = new Set(), frozen = null, rid = null, tab = 'list', sort = 'few', editing = null, getInst = null, busy = false, toastT = 0;
  try { sort = localStorage.getItem('jam.sort') || 'few'; } catch {}

  const show = d => d.showModal ? d.showModal() : d.setAttribute('open', '');
  const hide = d => d.close ? d.close() : d.removeAttribute('open');
  root.querySelectorAll('[data-close]').forEach(b => b.onclick = () => hide(b.closest('dialog')));
  const toast = t => { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, 3500); };
  const warn = t => { $('warn').hidden = !t; $('warnText').textContent = t || ''; };
  const say = e => (e && e.userMessage) || '保存できませんでした。電波を確かめて、もう一度押してください。';
  // 返事が10秒来なければ待つのをやめる
  const run = async fn => {
    let t;
    try { return [true, await Promise.race([fn(), new Promise((_, no) => t = setTimeout(() => no({}), 10000))])]; }
    catch (e) { return [false, say(e)]; }
    finally { clearTimeout(t); }
  };
  const ask = (title, text, yes) => new Promise(res => {
    $('askT').textContent = title; $('askP').textContent = text; $('askYes').textContent = yes;
    let ans = false;
    $('askYes').onclick = () => { ans = true; hide($('dAsk')); if (!$('dAsk').showModal) res(true); };
    $('askNo').onclick = () => { hide($('dAsk')); if (!$('dAsk').showModal) res(false); };
    $('dAsk').onclose = () => res(ans);
    show($('dAsk'));
  });

  // ---- 集計 ----
  const roundsAsc = () => [...st.rounds].sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1);
  const tally = () => {
    const c = new Map(), last = new Map();
    roundsAsc().forEach((r, i) => new Set(r.members).forEach(id => { c.set(id, (c.get(id) || 0) + 1); last.set(id, i + 1); }));
    return { c, last };
  };
  const byId = () => new Map(st.people.map(p => [p.id, p]));
  const names = (ids, m = byId()) => ids.map(id => m.has(id) ? label(m.get(id)) : '（消した人）').join('、');
  const same = () => { const n = {}; st.people.forEach(p => n[p.name] = (n[p.name] || 0) + 1); return n; };
  const label = p => same()[p.name] > 1 ? `${p.name}（受付${p.no}）` : p.name;

  // ---- 参加者の並び ----
  function groups() {
    const { c, last } = tally(), cnt = p => c.get(p.id) || 0, here = st.people.filter(p => !p.left), gone = st.people.filter(p => p.left).sort((a, b) => a.no - b.no);
    const few = (a, b) => cnt(a) - cnt(b) || (last.get(a.id) || 0) - (last.get(b.id) || 0) || a.no - b.no;
    let out;
    if (sort === 'inst') {
      const all = [...new Set(here.flatMap(p => p.instruments.length ? p.instruments : ['楽器なし']))];
      const rank = x => { const i = INST.indexOf(x); return i < 0 ? 99 : i; };
      all.sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1));
      out = all.map(x => [x, here.filter(p => (p.instruments.length ? p.instruments : ['楽器なし']).includes(x)).sort(few)]);
    } else out = [['', [...here].sort(sort === 'no' ? (a, b) => a.no - b.no : few)]];
    if (gone.length) out.push(['帰った人', gone]);
    let keys = out.flatMap(([g, ps]) => ps.map(p => g + '|' + p.id));
    // 選んでいる間は並びを動かさない（押し間違いを防ぐ）。新しく来た人は下に足す
    if (sel.size && frozen && frozen.sort === sort) {
      const pos = new Map(frozen.keys.map((k, i) => [k, i]));
      if (sort !== 'inst') out = out.map(([g, ps]) => [g, [...ps].sort((a, b) => (pos.get(g + '|' + a.id) ?? 1e6 + a.no) - (pos.get(g + '|' + b.id) ?? 1e6 + b.no))]);
    } else frozen = { sort, keys };
    return { out, c, last };
  }

  const rows = new Map(); // 行は使い回す
  function row(key) {
    if (rows.has(key)) return rows.get(key);
    const id = key.split('|').pop();
    const tick = h('span', { class: 'tick', 'aria-hidden': 'true' }, '✓'), nm = h('span', { class: 'nm' }), sub = h('span', { class: 'sub' }), n = h('span'), ct = h('span', { class: 'ct' }, n, h('i', {}, '回'));
    const pick = h('button', { class: 'pick', role: 'checkbox' }, tick, h('span', {}, nm, sub), ct);
    pick.onclick = () => {
      const p = st.people.find(x => x.id === id); if (!p) return;
      if (p.left) return openPerson(p);
      sel.has(id) ? sel.delete(id) : sel.add(id);
      render();
    };
    const fix = h('button', { class: 'fix' }, '直す');
    fix.onclick = () => openPerson(st.people.find(x => x.id === id));
    const el = h('div', { class: 'p' }, pick, fix);
    const r = { el, set(p, c, last, nR) {
      nm.textContent = p.name; n.textContent = c;
      sub.textContent = `受付${p.no}　${p.instruments.join('・') || '楽器なし'}${last && last === nR ? '　直前に参加' : ''}`;
      const on = sel.has(id); el.className = 'p' + (on ? ' on' : '') + (p.left ? ' gone' : '');
      pick.setAttribute('aria-checked', String(on)); pick.setAttribute('aria-label', `${p.name}、${p.instruments.join('、')}、${c}回`);
      fix.setAttribute('aria-label', `${p.name}を直す`);
    } };
    rows.set(key, r); return r;
  }

  const put = (host, kids) => { if (host.children.length !== kids.length || kids.some((k, i) => host.children[i] !== k)) host.replaceChildren(...kids); };

  function render() {
    if (!st || !st.ready) return;
    $('load').hidden = true;
    const ev = st.events.find(e => e.id === st.eventId);
    $('none').hidden = !!ev; $('app').hidden = !ev;
    if (!ev) { if (!$('firstName').value) $('firstName').value = `${today()} ジャムセッション`; return; }
    if (rid && !busy && st.rounds.some(r => r.id === rid)) { sel.clear(); rid = null; } // 遅れて保存が通っていた
    const m = byId(); for (const id of [...sel]) if (!m.has(id) || m.get(id).left) sel.delete(id);
    const asc = roundsAsc(), nR = asc.length;
    $('evtName').textContent = ev.name; $('nP').textContent = st.people.length; $('nR').textContent = nR;
    $('qrb').hidden = !opts.qr;
    $('list').hidden = tab !== 'list'; $('log').hidden = tab !== 'log'; $('bar').hidden = tab !== 'list';
    $('tabList').setAttribute('aria-selected', String(tab === 'list')); $('tabLog').setAttribute('aria-selected', String(tab === 'log'));
    const lastR = asc[nR - 1];
    $('now').hidden = !lastR;
    if (lastR) { $('nowH').textContent = `${nR}回目のセッション（${hhmm(lastR.at)}開始）`; $('nowP').textContent = names(lastR.members, m); $('nowUndo').onclick = () => undo(lastR.id, nR); }
    $('seg').hidden = !st.people.length;
    for (const b of $('seg').children) b.setAttribute('aria-pressed', String(b.dataset.s === sort));
    $('empty').hidden = !!st.people.length;
    $('empty').textContent = opts.qr ? 'まだ受付がありません。上の「QRコード」を参加者に見せてください。' : 'まだ誰もいません。下のボタンから足してください。';
    const g = groups(), kids = [], used = new Set();
    for (const [title, ps] of g.out) {
      if (title && ps.length) kids.push(head(title));
      for (const p of ps) { const k = title + '|' + p.id; used.add(k); const r = row(k); r.set(p, g.c.get(p.id) || 0, g.last.get(p.id), nR); kids.push(r.el); }
    }
    for (const k of rows.keys()) if (!used.has(k)) rows.delete(k);
    put($('people'), kids);
    // 下のボタン
    $('who').hidden = !sel.size; $('whoT').textContent = names([...sel], m);
    $('go').disabled = !sel.size || busy;
    $('go').textContent = busy ? '保存しています…' : sel.size ? `${sel.size}人でセッションを開始` : '名前を押して選ぶ';
    renderLog(asc, g.c, m);
    if ($('dEvents').open) renderEvents();
    renderOpen();
  }
  const heads = new Map();
  const head = t => { if (!heads.has(t)) heads.set(t, h('h2', { class: 'hd' }, t)); return heads.get(t); };

  let logKey = '';
  function renderLog(asc, c, m) {
    const key = JSON.stringify([asc, st.people]); if (key === logKey) return; logKey = key;
    const max = Math.max(1, ...c.values());
    const ps = [...st.people].sort((a, b) => (c.get(b.id) || 0) - (c.get(a.id) || 0) || a.no - b.no);
    $('counts').replaceChildren(...(ps.length ? ps.map(p => { const n = c.get(p.id) || 0;
      return h('div', { class: 'cnt' }, h('div', {}, h('span', { class: 'nm' }, label(p)), h('span', { class: 'sub' }, p.instruments.join('・') || '楽器なし')), h('div', { class: 'bar2' }, h('i', { style: `width:${n / max * 100}%` })), h('span', { class: 'ct' }, String(n), h('i', {}, '回')));
    }) : [h('p', { class: 'empty' }, 'まだ誰もいません。')]));
    $('rounds').replaceChildren(...(asc.length ? asc.map((r, i) => {
      const b = h('button', { class: 'plain', 'aria-label': `${i + 1}回目を取り消す` }, '取り消す'); b.onclick = () => undo(r.id, i + 1);
      return h('div', { class: 'rnd' }, h('h3', {}, `${i + 1}回目`, h('small', {}, `${hhmm(r.at)}開始`)), h('p', {}, names(r.members, m)), b);
    }).reverse() : [h('p', { class: 'empty' }, 'まだセッションはありません。')]));
  }

  // ---- 操作 ----
  $('go').onclick = async () => {
    if (busy || !sel.size) return;
    busy = true; rid = rid || uid(); const id = rid, ids = [...sel]; render();
    const [ok, msg] = await run(() => store.startRound(id, ids));
    busy = false;
    if (ok) { sel.clear(); rid = null; frozen = null; toast(`${ids.length}人のセッションを記録しました`); scrollTo({ top: 0 }); } else toast(msg);
    render();
  };
  $('clear').onclick = () => { sel.clear(); render(); };
  async function undo(id, n) {
    const r = st.rounds.find(x => x.id === id); if (!r) return;
    if (!await ask(`${n}回目を取り消しますか？`, `${names(r.members)} の参加回数が、1回ずつ減ります。`, '取り消す')) return;
    const [ok, msg] = await run(() => store.undoRound(id)); toast(ok ? '取り消しました' : msg);
  }
  $('tabList').onclick = () => { tab = 'list'; render(); }; $('tabLog').onclick = () => { tab = 'log'; render(); };
  for (const b of $('seg').children) b.onclick = () => { sort = b.dataset.s; frozen = null; try { localStorage.setItem('jam.sort', sort); } catch {} render(); };

  function openPerson(p, draft) {
    editing = p ? p.id : null;
    $('pTitle').textContent = p ? `受付${p.no}　${p.name}` : '参加者を足す';
    $('pName').value = draft ? draft.name : p ? p.name : '';
    getInst = instrumentPicker($('pInst'), 'pOther', draft ? draft.instruments : p ? p.instruments : []);
    $('pErr').textContent = '';
    const played = p && st.rounds.some(r => r.members.includes(p.id));
    $('pLeft').parentNode.hidden = !p; $('pLeft').textContent = p && p.left ? '戻ってきた' : '帰った人にする';
    $('pDel').hidden = !!played; // 回数の記録がある人は消せない
    if (!$('dPerson').open) show($('dPerson'));
  }
  $('add').onclick = () => openPerson(null);
  let newId = null;
  $('fPerson').onsubmit = async e => {
    e.preventDefault();
    const name = clean($('pName').value), instruments = getInst(), id = editing;
    if (!name) { $('pErr').textContent = '名前を入れてください。'; return; }
    if (!instruments.length) { $('pErr').textContent = '楽器を選んでください。'; return; }
    const b = $('fPerson').querySelector('.main'); if (b.disabled) return; b.disabled = true;
    if (!id) newId = newId || uid(); // やり直しても二重に足さない
    const [ok, msg] = await run(() => id ? store.updatePerson(id, { name, instruments }) : store.addPerson({ id: newId, name, instruments }));
    b.disabled = false;
    if (!ok) { $('pErr').textContent = msg; return; }
    newId = null; hide($('dPerson')); toast(id ? '直しました' : `${name}さんを足しました`);
  };
  $('pLeft').onclick = async () => {
    const p = st.people.find(x => x.id === editing); if (!p) return;
    const [ok, msg] = await run(() => store.updatePerson(p.id, { left: !p.left })); if (ok) hide($('dPerson')); else $('pErr').textContent = msg;
  };
  $('pDel').onclick = async () => {
    const p = st.people.find(x => x.id === editing); if (!p) return;
    hide($('dPerson'));
    if (!await ask(`${p.name}さんを消しますか？`, '名簿から消えます。元には戻せません。', '消す')) return;
    const [ok, msg] = await run(() => store.removePerson(p.id)); toast(ok ? '消しました' : msg);
  };

  function renderEvents() {
    $('evList').replaceChildren(...st.events.map(ev => {
      const o = h('button', { class: 'o', type: 'button' }, ev.name, ev.id === st.eventId ? h('small', {}, 'いま開いています') : null);
      o.onclick = () => { sel.clear(); rid = null; frozen = null; store.selectEvent(ev.id); hide($('dEvents')); };
      const x = h('button', { class: 'x', type: 'button', 'aria-label': `${ev.name}を消す` }, '消す');
      x.onclick = async () => {
        hide($('dEvents'));
        if (!await ask(`「${ev.name}」を消しますか？`, 'この日の名簿と回数の記録が、すべて消えます。元には戻せません。', 'すべて消す')) return;
        const [ok, msg] = await run(() => store.deleteEvent(ev.id)); toast(ok ? '消しました' : msg);
      };
      return h('div', { class: 'ev' }, o, x);
    }));
  }
  $('evt').onclick = () => { renderEvents(); $('evNew').value = `${today()} ジャムセッション`; show($('dEvents')); };
  const create = (input, done) => async e => {
    e.preventDefault(); const name = clean(input.value); if (!name) return toast('名前を入れてください。');
    const b = e.target.querySelector('.main'); if (b.disabled) return; b.disabled = true;
    const [ok, msg] = await run(() => store.createEvent(name)); b.disabled = false;
    if (ok) { input.value = ''; sel.clear(); frozen = null; tab = 'list'; done(); render(); } else toast(msg);
  };
  $('firstForm').onsubmit = create($('firstName'), () => {});
  $('fEvent').onsubmit = create($('evNew'), () => hide($('dEvents')));

  // ---- QR（公開版だけ） ----
  function renderOpen() {
    if (!opts.qr) return;
    const ev = st.events.find(e => e.id === st.eventId);
    $('openT').textContent = st.open ? '受付中です' : 'この日の受付は閉じています';
    $('openB').textContent = st.open ? '受付を閉じる' : '受付を開ける';
    $('openB').onclick = async () => { const [ok, msg] = await run(() => store.setOpen(!st.open)); if (!ok) toast(msg); };
  }
  if (opts.qr) $('qrb').onclick = () => { $('qrBox').innerHTML = opts.qr.svg(); $('qrUrl').textContent = opts.qr.url.replace(/^https:\/\//, ''); show($('dQr')); };

  // 新しい版に変わった時に、選びかけ・入力しかけを戻す
  const hot = self.claude && self.claude.hot;
  const restore = d => { if (d && d.sel) { sel = new Set(d.sel); tab = d.tab || tab; if (d.form) pendingForm = d.form; } };
  let pendingForm = null;
  if (hot) {
    hot.snapshot && hot.snapshot(() => ({ sel: [...sel], tab, form: $('dPerson').open ? { id: editing, name: $('pName').value, instruments: getInst() } : null }));
    if (hot.ready) hot.ready(d => { restore(d); render(); }); else restore(hot.data);
  }

  store.subscribe((s, note) => {
    if (s) st = s;
    warn(note || '');
    render();
    if (pendingForm && st && st.ready) { const f = pendingForm; pendingForm = null; const p = f.id && st.people.find(x => x.id === f.id); if (p || !f.id) openPerson(p || null, f); }
  });
}
self.JamUI = { start, instrumentPicker, clean, uid, INST };
}
