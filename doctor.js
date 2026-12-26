/* TL MC Doctor — 官网自助修理 AI 入口（独立注入，不改动主页内容） */
(function () {
  var API = 'https://doctor.tlstudio.cn';
  if (document.getElementById('tl-doctor-root')) return;

  var css = document.createElement('style');
  css.textContent = [
    '#tl-doctor-root{position:fixed;left:18px;bottom:18px;z-index:2147483000;font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;color:var(--text,#1c2430)}',
    '#tl-doctor-fab{display:inline-flex;align-items:center;gap:7px;height:44px;padding:0 16px;border-radius:999px;border:1px solid rgba(120,140,170,.35);background:linear-gradient(135deg,#0b1220,#18304a);color:#fff;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.28);font-size:13px;font-weight:600;letter-spacing:.3px;transition:transform .18s,box-shadow .18s}',
    '#tl-doctor-fab:hover{transform:translateY(-2px);box-shadow:0 12px 30px rgba(0,0,0,.35)}',
    '#tl-doctor-fab .dot{width:8px;height:8px;border-radius:50%;background:#3ddc97;box-shadow:0 0 0 3px rgba(61,220,151,.2)}',
    '#tl-doctor-fab .dot.bad{background:#ff5b5b;box-shadow:0 0 0 3px rgba(255,91,91,.2)}',
    '#tl-doctor-panel{position:absolute;left:0;bottom:56px;width:380px;max-width:calc(100vw - 36px);height:540px;max-height:calc(100vh - 90px);display:none;flex-direction:column;border-radius:16px;overflow:hidden;background:#fff;color:#1c2430;border:1px solid rgba(120,140,170,.28);box-shadow:0 20px 60px rgba(0,0,0,.35)}',
    '#tl-doctor-panel.open{display:flex}',
    '#tl-doctor-hd{padding:14px 16px;background:linear-gradient(135deg,#0b1220,#18304a);color:#fff;display:flex;align-items:center;justify-content:space-between}',
    '#tl-doctor-hd b{font-size:15px;display:block}',
    '#tl-doctor-hd small{font-size:11px;opacity:.75}',
    '#tl-doctor-close{border:0;background:rgba(255,255,255,.14);color:#fff;width:28px;height:28px;border-radius:8px;cursor:pointer;font-size:16px;line-height:1}',
    '#tl-doctor-status{padding:8px 14px;background:#f2f6fb;font-size:12px;color:#33475f;border-bottom:1px solid #e6ecf3;display:flex;flex-wrap:wrap;gap:6px;align-items:center}',
    '#tl-doctor-status .pill{background:#e3f6ee;color:#0f7a52;padding:2px 8px;border-radius:999px;font-weight:600}',
    '#tl-doctor-status .pill.off{background:#ffe9e9;color:#c02b2b}',
    '#tl-doctor-chips{display:flex;flex-wrap:wrap;gap:6px;padding:10px 12px;border-bottom:1px solid #eef2f6}',
    '#tl-doctor-chips button{border:1px solid #d9e2ec;background:#f8fafc;color:#33475f;border-radius:999px;padding:4px 10px;font-size:12px;cursor:pointer}',
    '#tl-doctor-chips button:hover{background:#eaf2fb;border-color:#9fc4e8}',
    '#tl-doctor-msg{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:#fbfcfe}',
    '.tl-doc-row{display:flex;flex-direction:column;max-width:88%}',
    '.tl-doc-row.me{align-self:flex-end;align-items:flex-end}',
    '.tl-doc-row.ai{align-self:flex-start;align-items:flex-start}',
    '.tl-doc-bub{padding:9px 12px;border-radius:14px;font-size:13px;white-space:pre-wrap;word-break:break-word}',
    '.tl-doc-row.me .tl-doc-bub{background:#18304a;color:#fff;border-bottom-right-radius:4px}',
    '.tl-doc-row.ai .tl-doc-bub{background:#eef2f7;color:#1c2430;border-bottom-left-radius:4px}',
    '.tl-doc-meta{font-size:11px;color:#7c8ba0;margin-top:3px}',
    '.tl-doc-meta .tag{display:inline-block;padding:1px 6px;border-radius:6px;background:#e7f0fa;color:#1e5fa8;margin-right:4px}',
    '.tl-doc-meta .tag.warn{background:#fff0d9;color:#a86400}',
    '#tl-doctor-form{display:flex;gap:8px;padding:10px 12px;border-top:1px solid #eef2f6;background:#fff}',
    '#tl-doctor-input{flex:1;border:1px solid #d9e2ec;border-radius:10px;padding:9px 11px;font-size:13px;outline:none;min-width:0}',
    '#tl-doctor-input:focus{border-color:#3b82c4}',
    '#tl-doctor-send{border:0;background:#18304a;color:#fff;border-radius:10px;padding:0 15px;font-size:13px;font-weight:600;cursor:pointer}',
    '#tl-doctor-send:disabled{opacity:.5;cursor:default}',
    '@media(max-width:520px){#tl-doctor-panel{height:72vh;left:-18px;width:calc(100vw - 36px)}#tl-doctor-root{left:12px;bottom:12px}}'
  ].join('');
  document.head.appendChild(css);

  var root = document.createElement('div');
  root.id = 'tl-doctor-root';
  root.innerHTML =
    '<div id="tl-doctor-panel" role="dialog" aria-label="自助修理 AI">' +
      '<div id="tl-doctor-hd"><div><b>自助修理 AI</b><small>星河 NEWWORK · 服务器故障诊断</small></div><button id="tl-doctor-close" type="button" aria-label="关闭">&times;</button></div>' +
      '<div id="tl-doctor-status"><span class="pill">检测中…</span></div>' +
      '<div id="tl-doctor-chips">' +
        '<button type="button" data-q="服务器现在能进吗，几个人在线">服务器状态</button>' +
        '<button type="button" data-q="官网打不开了，帮我修一下">修官网</button>' +
        '<button type="button" data-q="帮我清理一下官网缓存">清缓存</button>' +
        '<button type="button" data-q="把服务器人数上限改成 500">改设置(需审核)</button>' +
      '</div>' +
      '<div id="tl-doctor-msg"></div>' +
      '<form id="tl-doctor-form"><input id="tl-doctor-input" type="text" placeholder="描述故障，如：进不去 / 皮肤加载失败" autocomplete="off"><button id="tl-doctor-send" type="submit">发送</button></form>' +
    '</div>' +
    '<button id="tl-doctor-fab" type="button"><span class="dot"></span><span>自助修理</span></button>';
  document.body.appendChild(root);

  var panel = document.getElementById('tl-doctor-panel');
  var fab = document.getElementById('tl-doctor-fab');
  var msgBox = document.getElementById('tl-doctor-msg');
  var statusBox = document.getElementById('tl-doctor-status');
  var input = document.getElementById('tl-doctor-input');
  var sendBtn = document.getElementById('tl-doctor-send');

  function addMsg(role, text, meta) {
    var row = document.createElement('div');
    row.className = 'tl-doc-row ' + role;
    var bub = document.createElement('div');
    bub.className = 'tl-doc-bub';
    bub.textContent = text;
    row.appendChild(bub);
    if (meta) {
      var m = document.createElement('div');
      m.className = 'tl-doc-meta';
      m.innerHTML = meta;
      row.appendChild(m);
    }
    msgBox.appendChild(row);
    msgBox.scrollTop = msgBox.scrollHeight;
    return row;
  }

  function loadStatus() {
    fetch(API + '/status', { headers: { 'Accept': 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var mc = d.mc || {};
        var online = Boolean(mc.online);
        fab.querySelector('.dot').className = 'dot' + (online ? '' : ' bad');
        var players = mc.players || {};
        statusBox.innerHTML =
          '<span class="pill' + (online ? '' : ' off') + '">' + (online ? '服务器在线' : '服务器离线') + '</span>' +
          '<span>' + (online ? ((players.online || 0) + '/' + (players.max || '?') + ' 人 · ' + (mc.version || '')) : '暂不可进服') + '</span>' +
          (d.driftCount ? '<span class="pill off">可修复 ' + d.driftCount + ' 项</span>' : '');
      })
      .catch(function () { statusBox.innerHTML = '<span class="pill off">诊断服务暂不可用</span>'; });
  }

  function send(text) {
    text = String(text || '').trim();
    if (!text) return;
    addMsg('me', text);
    input.value = '';
    sendBtn.disabled = true;
    fetch(API + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text })
    })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var meta = [];
        if (d.intent === 'config') meta.push('<span class="tag warn">已转人工审核</span>');
        else if (d.intent === 'repair') meta.push('<span class="tag">自动维修</span>');
        else meta.push('<span class="tag">诊断</span>');
        if (d.ticket) meta.push('工单 #' + d.ticket.id);
        if (d.actions && d.actions.length) meta.push('修复 ' + d.actions.filter(function (a) { return a.ok; }).length + ' 项');
        addMsg('ai', (d && d.reply) || '诊断服务暂时没有响应，请稍后再试。', meta.join(' '));
        if (d.actions && d.actions.length) loadStatus();
      })
      .catch(function () { addMsg('ai', '连接诊断服务失败，请稍后再试。'); })
      .finally(function () { sendBtn.disabled = false; input.focus(); });
  }

  fab.addEventListener('click', function () {
    var open = panel.classList.toggle('open');
    if (open) { loadStatus(); input.focus(); }
  });
  document.getElementById('tl-doctor-close').addEventListener('click', function () { panel.classList.remove('open'); });
  document.getElementById('tl-doctor-form').addEventListener('submit', function (e) { e.preventDefault(); send(input.value); });
  root.querySelectorAll('#tl-doctor-chips button').forEach(function (b) {
    b.addEventListener('click', function () { send(b.getAttribute('data-q')); });
  });

  loadStatus();
})();
