// 保存先の関数を呼ぶ。8秒で待つのをやめる。
self.jamCall = async (fn, args) => {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
  try {
    const r = await fetch(`${JAM.url}/rest/v1/rpc/${fn}`, { method: 'POST', signal: c.signal, cache: 'no-store', headers: { apikey: JAM.key, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    if (!r.ok) throw new Error('http ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
};
