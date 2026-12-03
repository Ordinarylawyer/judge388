/*
 * Judge388 — 画面（イラスト・条件設定・結果表示）
 */
(function () {
  'use strict';
  const J = window.J388;
  const E = J.engine;
  const OWNERS = E.OWNERS;
  const BUYERS = ['X', 'Y', 'A', 'B', 'C', 'D'];
  const STATUS_LABEL = { ok: '充足', ng: '非充足', unclear: '要検討', na: '判断不要' };
  const VERDICT = {
    ok: { badge: '成立', text: '法定地上権は成立する。' },
    ng: { badge: '不成立', text: '法定地上権は成立しない。' },
    unclear: { badge: '要検討', text: '判例上明確でない要素があり、成否は個別の検討を要する。' }
  };
  const SEG_NO = { R1: '①', R2: '②', R3: '③', R4: '④' };

  let st = E.defaultState();
  let tab = 'm1';
  let focusCard = null;
  let currentPreset = '';

  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const color = (p) => (J.PERSONS[p] || J.PERSONS.E).color;
  const who = E.who;

  // ---------- 状態操作 ----------
  // data-path（例：m1.target）を状態のキーに分解する。先頭は m1・m2・auction に限り、
  // 各キーは英数字のみ（__proto__・constructor・prototype は拒む）。不正なら null
  const PATH_ROOTS = ['m1', 'm2', 'auction'];
  const hasOwn = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
  function pathKeys(path) {
    const ks = String(path).split('.');
    if (!PATH_ROOTS.includes(ks[0])) return null;
    for (const k of ks) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return null;
      if (!/^[A-Za-z][A-Za-z0-9]*$/.test(k)) return null;
    }
    return ks;
  }
  function getPath(path) {
    const ks = pathKeys(path);
    if (!ks) return undefined;
    let o = st;
    for (const k of ks) {
      if (!hasOwn(o, k)) return undefined;
      o = o[k];
    }
    return o;
  }
  function setPath(path, val) {
    const ks = pathKeys(path);
    if (!ks) return;
    let o = st;
    for (let i = 0; i < ks.length - 1; i++) {
      const k = ks[i];
      if (k === '__proto__' || k === 'constructor' || k === 'prototype' || !hasOwn(o, k)) return;
      o = o[k];
    }
    const last = ks[ks.length - 1];
    if (last === '__proto__' || last === 'constructor' || last === 'prototype' || !hasOwn(o, last)) return;
    o[last] = val;
  }
  function snapOf(key) { return key === 'm2' ? st.m2 : st.m1; }

  // 入力の整合性を保つ
  function normalize() {
    ['m1', 'm2'].forEach((k) => {
      const s = st[k];
      if (s.landShares) {
        s.landShares = s.landShares.filter((o) => s.landOwners.includes(o));
        if (!s.landShares.length || s.landShares.length === s.landOwners.length) s.landShares = null;
      }
      if (s.bldgShares) {
        s.bldgShares = s.bldgShares.filter((o) => s.bldgOwners.includes(o));
        if (!s.bldgShares.length || s.bldgShares.length === s.bldgOwners.length) s.bldgShares = null;
      }
    });
    if (!st.m2.enabled) {
      st.auction.executed = 'm1';
      st.auction.m1Status = 'alive';
    }
    if (st.auction.m1Status === 'extinguished') st.auction.executed = 'm2';
    if (st.auction.ownersUnchanged) {
      const own = E.auctionOwners(st);
      st.auction.landOwners = own.land.slice();
      st.auction.bldgOwners = own.bldg.slice();
    }
  }

  // ---------- タブ ----------
  const TABS = [
    { id: 'm1', title: '① 1番抵当権設定時', sub: '基準時になり得る時点' },
    { id: 'm2', title: '② 2番抵当権設定時', sub: '後順位抵当権（任意）' },
    { id: 'auction', title: '③ 競売（売却）時', sub: '建物の状況・実行の態様' },
    { id: 'after', title: '④ 売却後', sub: '買受人・判定結果' }
  ];
  const TAB_HELP = {
    m1: '1番抵当権を設定した時点の状況です。土地・建物・抵当権の札をクリックすると、右側の該当欄に移動します。',
    m2: '後順位の抵当権を設定した場合に使います（判例上、先順位・後順位の設定時のどちらを基準とするかが問題になります）。',
    auction: '抵当権の実行（売却）直前の状況です。抵当権設定後の譲渡、建物の再築、先順位抵当権の消滅などを設定します。',
    after: '売却後の所有関係です。土地と建物の所有者が異なるに至ったか（要件4）を確認します。'
  };

  function renderTabs() {
    $('#tabs').innerHTML = TABS.map((t) => {
      const off = t.id === 'm2' && !st.m2.enabled;
      return '<button type="button" role="tab" class="tab' + (off ? ' off' : '') + '" data-tab="' + t.id + '" aria-selected="' + (tab === t.id) + '">' +
        esc(t.title) + '<small>' + esc(off ? '未設定（クリックで追加）' : t.sub) + '</small></button>';
    }).join('');
    $('#tabHelp').textContent = TAB_HELP[tab];
  }

  // ---------- イラスト（SVG） ----------
  function badge(x, y, p, r) {
    r = r || 13;
    return '<g><circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + color(p) + '" stroke="#fff" stroke-width="2"/>' +
      '<text x="' + x + '" y="' + (y + 4.5) + '" text-anchor="middle" font-size="' + (r * 0.95) + '" font-weight="700" fill="#fff">' + esc(p) + '</text></g>';
  }
  function badges(x, y, arr, label) {
    let s = '';
    arr.forEach((p, i) => { s += badge(x + i * 26, y, p); });
    if (label) s += '<text x="' + (x + arr.length * 26 - 4) + '" y="' + (y + 5) + '" font-size="12" fill="#334155">' + esc(label) + '</text>';
    return s;
  }
  function tag(x, y, text, sub, opts) {
    opts = opts || {};
    const w = opts.w || 118;
    const fill = opts.dead ? '#e5e7eb' : (opts.fill || '#7c2d12');
    const tc = opts.dead ? '#6b7280' : '#fff';
    let s = '<g class="hit" data-card="card-mort"><rect class="hl" x="' + x + '" y="' + y + '" width="' + w + '" height="34" rx="6" fill="' + fill + '" stroke="#fff" stroke-width="1.5"/>' +
      '<text x="' + (x + 8) + '" y="' + (y + 14) + '" font-size="11.5" font-weight="700" fill="' + tc + '">' + esc(text) + '</text>' +
      '<text x="' + (x + 8) + '" y="' + (y + 28) + '" font-size="10.5" fill="' + tc + '" opacity=".9">' + esc(sub) + '</text>';
    if (opts.dead) s += '<line x1="' + (x + 4) + '" y1="' + (y + 17) + '" x2="' + (x + w - 4) + '" y2="' + (y + 17) + '" stroke="#6b7280" stroke-width="1.5"/>';
    return s + '</g>';
  }

  function sceneModel(res) {
    // 表示する時点のスナップショットを作る
    const a = st.auction;
    if (tab === 'm1' || tab === 'm2') {
      const s = snapOf(tab);
      const tags = [];
      const ranks = tab === 'm2' ? ['m1', 'm2'] : ['m1'];
      ranks.forEach((k) => tags.push({ key: k, target: st[k].target, debtor: st[k].debtor, dead: false }));
      return {
        building: s.building, landOwners: s.landOwners, bldgOwners: s.bldgOwners,
        landShares: s.landShares, bldgShares: s.bldgShares, target: s.target,
        tags: tags, mode: 'set'
      };
    }
    const own = E.auctionOwners(st);
    if (tab === 'auction') {
      const tags = [];
      tags.push({ key: 'm1', target: st.m1.target, debtor: st.m1.debtor, dead: st.m2.enabled && a.m1Status === 'extinguished' });
      if (st.m2.enabled) tags.push({ key: 'm2', target: st.m2.target, debtor: st.m2.debtor, dead: false });
      const baseExists = st.m1.building === 'exists' || (st.m2.enabled && st.m2.building === 'exists');
      return {
        building: a.bldgState === 'gone' ? 'gone' : (baseExists ? (a.bldgState === 'rebuilt' ? 'rebuilt' : 'exists') : 'later'),
        landOwners: own.land,
        bldgOwners: a.bldgState === 'rebuilt' ? [a.newOwner] : own.bldg,
        tags: tags, mode: 'auction'
      };
    }
    // after
    const baseExists = st.m1.building === 'exists' || (st.m2.enabled && st.m2.building === 'exists');
    return {
      building: a.bldgState === 'gone' ? 'gone' : (baseExists ? (a.bldgState === 'rebuilt' ? 'rebuilt' : 'exists') : 'later'),
      landOwners: res.after.land, bldgOwners: res.after.bldg, tags: [], mode: 'after', res: res
    };
  }

  function renderScene(res) {
    const m = sceneModel(res);
    let s = '';
    s += '<defs>' +
      '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8f1fb"/><stop offset="1" stop-color="#f7fbff"/></linearGradient>' +
      '<pattern id="soil" width="14" height="14" patternUnits="userSpaceOnUse"><rect width="14" height="14" fill="#a67c52"/><circle cx="3" cy="4" r="1.2" fill="#8d6640"/><circle cx="10" cy="10" r="1" fill="#8d6640"/></pattern>' +
      '<pattern id="hatchOk" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="rgba(21,128,61,.18)"/><line x1="0" y1="0" x2="0" y2="8" stroke="#15803d" stroke-width="3"/></pattern>' +
      '<pattern id="hatchUn" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="rgba(180,83,9,.15)"/><line x1="0" y1="0" x2="0" y2="8" stroke="#b45309" stroke-width="3"/></pattern>' +
      '</defs>';
    s += '<rect width="560" height="360" fill="url(#sky)"/>';
    s += '<text x="16" y="24" font-size="13" font-weight="700" fill="#1e3a5f">' + esc(TABS.find((t) => t.id === tab).title) + '</text>';

    // 土地
    const selL = focusCard === 'card-land' ? ' sel' : '';
    s += '<g class="hit' + selL + '" data-card="card-land">' +
      '<rect class="hl" x="30" y="246" width="500" height="92" rx="6" fill="url(#soil)" stroke="#6b4f2c" stroke-width="1.5"/>' +
      '<rect x="30" y="246" width="500" height="14" rx="4" fill="#7fb069"/>' +
      '<text x="46" y="288" font-size="17" font-weight="800" fill="#fff">土地</text>';
    const lo = E.uniq(m.landOwners);
    s += '<text x="46" y="310" font-size="11.5" fill="#fff">所有者：' + esc(who(lo)) + '</text>';
    s += badges(46, 322, lo, '');
    if (m.mode === 'set' && m.landShares && lo.length > 1 && (m.target === 'land' || m.target === 'both')) {
      s += '<text x="' + (46 + lo.length * 26 + 4) + '" y="327" font-size="11" fill="#fff">抵当権の目的：' + esc(m.landShares.join('・')) + '持分</text>';
    }
    s += '</g>';

    // 建物
    const selB = focusCard === 'card-bldg' ? ' sel' : '';
    s += '<g class="hit' + selB + '" data-card="card-bldg">';
    const bo = E.uniq(m.bldgOwners);
    if (m.building === 'exists' || m.building === 'rebuilt') {
      const isNew = m.building === 'rebuilt';
      s += '<polygon class="hl" points="188,150 280,92 372,150" fill="' + (isNew ? '#475569' : '#9a3b2e') + '" stroke="#5b2018" stroke-width="1.5"/>' +
        '<rect class="hl" x="200" y="150" width="160" height="96" fill="' + (isNew ? '#e2e8f0' : '#f3e6cf') + '" stroke="#6b4f2c" stroke-width="1.5"/>' +
        '<rect x="266" y="196" width="28" height="50" fill="#7a5230"/>' +
        '<rect x="214" y="166" width="34" height="26" fill="#bfdbfe" stroke="#64748b"/>' +
        '<rect x="312" y="166" width="34" height="26" fill="#bfdbfe" stroke="#64748b"/>' +
        '<text x="280" y="136" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">' + (isNew ? '新建物' : '建物') + '</text>';
      s += '<text x="280" y="214" text-anchor="middle" font-size="0">.</text>';
      const bx = 280 - (bo.length * 26) / 2 + 13;
      s += badges(bx, 72, bo, '');
      s += '<text x="280" y="50" text-anchor="middle" font-size="11.5" fill="#334155">建物所有者：' + esc(who(bo)) + '</text>';
    } else if (m.building === 'constructing') {
      s += '<rect class="hl" x="200" y="150" width="160" height="96" fill="none" stroke="#64748b" stroke-width="2" stroke-dasharray="6 4"/>' +
        '<line x1="200" y1="246" x2="360" y2="150" stroke="#94a3b8" stroke-width="2"/><line x1="200" y1="150" x2="360" y2="246" stroke="#94a3b8" stroke-width="2"/>' +
        '<rect x="200" y="196" width="160" height="50" fill="#e5e7eb" stroke="#64748b"/>' +
        '<text x="280" y="226" text-anchor="middle" font-size="14" font-weight="700" fill="#475569">建築中（未完成）</text>';
      const bx = 280 - (bo.length * 26) / 2 + 13;
      s += badges(bx, 118, bo, '');
    } else if (m.building === 'gone') {
      s += '<rect class="hl" x="200" y="150" width="160" height="96" fill="none" stroke="#94a3b8" stroke-width="2" stroke-dasharray="6 4"/>' +
        '<path d="M205 246 L230 226 L250 238 L270 220 L300 240 L330 224 L355 246 Z" fill="#9ca3af"/>' +
        '<text x="280" y="196" text-anchor="middle" font-size="14" font-weight="700" fill="#475569">建物滅失</text>';
    } else if (m.building === 'later') {
      s += '<polygon class="hl" points="188,150 280,92 372,150" fill="#cbd5e1" stroke="#64748b" stroke-width="1.5" stroke-dasharray="5 3"/>' +
        '<rect class="hl" x="200" y="150" width="160" height="96" fill="#f1f5f9" stroke="#64748b" stroke-width="1.5" stroke-dasharray="5 3"/>' +
        '<text x="280" y="196" text-anchor="middle" font-size="13" font-weight="700" fill="#475569">抵当権設定後に</text>' +
        '<text x="280" y="214" text-anchor="middle" font-size="13" font-weight="700" fill="#475569">築造された建物</text>';
      const bx = 280 - (bo.length * 26) / 2 + 13;
      s += badges(bx, 72, bo, '');
    } else {
      s += '<rect class="hl" x="200" y="150" width="160" height="96" fill="rgba(255,255,255,.4)" stroke="#94a3b8" stroke-width="2" stroke-dasharray="6 4"/>' +
        '<text x="280" y="196" text-anchor="middle" font-size="15" font-weight="700" fill="#64748b">更地</text>' +
        '<text x="280" y="216" text-anchor="middle" font-size="11.5" fill="#64748b">（建物なし）</text>';
    }
    s += '</g>';

    // 抵当権の札
    const landTags = m.tags.filter((t) => t.target === 'land' || t.target === 'both');
    const bldgTags = m.tags.filter((t) => t.target === 'building' || t.target === 'both');
    landTags.forEach((t, i) => {
      s += tag(400 - i * 126, 286, (t.key === 'm1' ? '①' : '②') + ' 抵当権' + (t.target === 'both' ? '（共同）' : ''),
        '債務者 ' + (t.debtor === 'E' ? 'E（第三者）' : t.debtor) + (t.dead ? '・消滅' : ''), { dead: t.dead, fill: t.key === 'm2' ? '#9a3412' : '#7c2d12' });
    });
    bldgTags.forEach((t, i) => {
      s += tag(380, 158 + i * 40, (t.key === 'm1' ? '①' : '②') + ' 抵当権' + (t.target === 'both' ? '（共同）' : ''),
        '債務者 ' + (t.debtor === 'E' ? 'E（第三者）' : t.debtor) + (t.dead ? '・消滅' : ''), { dead: t.dead, w: 116, fill: t.key === 'm2' ? '#9a3412' : '#7c2d12' });
    });
    if (m.mode !== 'after' && !m.tags.length) {
      s += '<text x="420" y="300" font-size="12" fill="#fff">抵当権なし</text>';
    }

    // 売却後：買受人・法定地上権の表示
    if (m.mode === 'after') {
      const res = m.res;
      s += '<g class="hit" data-card="card-sale">';
      if (res.sold.land) s += '<rect class="hl" x="370" y="300" width="150" height="22" rx="4" fill="#0f766e"/><text x="378" y="316" font-size="12" font-weight="700" fill="#fff">売却 → 買受人 ' + esc(st.auction.buyerLand) + '</text>';
      if (res.sold.bldg && st.auction.bldgState === 'same') s += '<rect class="hl" x="380" y="100" width="150" height="22" rx="4" fill="#0f766e"/><text x="388" y="116" font-size="12" font-weight="700" fill="#fff">売却 → 買受人 ' + esc(st.auction.buyerBldg) + '</text>';
      s += '</g>';
      const v = res.verdict;
      if (m.building !== 'none' && m.building !== 'gone') {
        if (v === 'ok') {
          s += '<rect x="180" y="242" width="200" height="22" rx="4" fill="url(#hatchOk)" stroke="#15803d" stroke-width="2"/>' +
            '<rect x="208" y="268" width="144" height="20" rx="4" fill="#15803d"/><text x="280" y="282" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">法定地上権 成立</text>';
        } else if (v === 'unclear') {
          s += '<rect x="180" y="242" width="200" height="22" rx="4" fill="url(#hatchUn)" stroke="#b45309" stroke-width="2" stroke-dasharray="5 3"/>' +
            '<rect x="208" y="268" width="144" height="20" rx="4" fill="#b45309"/><text x="280" y="282" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">法定地上権 要検討</text>';
        } else {
          s += '<rect x="180" y="242" width="200" height="22" rx="4" fill="rgba(185,28,28,.08)" stroke="#b91c1c" stroke-width="2" stroke-dasharray="5 3"/>' +
            '<rect x="196" y="268" width="168" height="20" rx="4" fill="#b91c1c"/><text x="280" y="282" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">法定地上権 不成立</text>';
        }
      }
    }
    $('#scene').innerHTML = s;

    // 凡例
    const people = { A: '人物A', B: '人物B', C: '人物C', D: '人物D', E: '第三者E（債務者）', X: '買受人X', Y: '買受人Y' };
    $('#legend').innerHTML = Object.keys(people).map((p) =>
      '<span class="p"><span class="dot pc-' + p + '">' + p + '</span>' + esc(people[p]) + '</span>').join('');
  }

  // ---------- 条件設定欄 ----------
  function personOpts(path, list, multi, current) {
    return '<div class="opts">' + list.map((p) => {
      const checked = multi ? current.includes(p) : current === p;
      return '<label class="opt person"><input type="' + (multi ? 'checkbox' : 'radio') + '" name="' + path + '" data-path="' + path + '" data-' + (multi ? 'member' : 'value') + '="' + p + '"' + (checked ? ' checked' : '') + '>' +
        '<span class="dot pc-' + p + '">' + p + '</span></label>';
    }).join('') + '</div>';
  }
  function radios(path, options, current) {
    return '<div class="opts">' + options.map((o) =>
      '<label class="opt"><input type="radio" name="' + path + '" data-path="' + path + '" data-value="' + o[0] + '"' + (current === o[0] ? ' checked' : '') + (o[2] ? ' disabled' : '') + '> ' + esc(o[1]) + '</label>'
    ).join('') + '</div>';
  }
  function check(path, label, current, hint) {
    return '<label class="check"><input type="checkbox" data-path="' + path + '" data-bool="1"' + (current ? ' checked' : '') + '><span>' + esc(label) +
      (hint ? '<span class="hint block">' + esc(hint) + '</span>' : '') + '</span></label>';
  }
  function selectP(path, list, current, labels) {
    return '<select data-path="' + path + '" data-select="1">' + list.map((p) =>
      '<option value="' + p + '"' + (current === p ? ' selected' : '') + '>' + esc((labels && labels[p]) || p) + '</option>').join('') + '</select>';
  }
  function field(label, body, hint) {
    return '<div class="field"><span class="lbl">' + esc(label) + '</span>' + body + (hint ? '<p class="hint">' + esc(hint) + '</p>' : '') + '</div>';
  }
  function card(id, ico, icoText, title, body) {
    return '<section class="card" id="' + id + '"><h3><span class="ico ' + ico + '">' + icoText + '</span>' + esc(title) + '</h3>' + body + '</section>';
  }

  function editorSnapshot(key) {
    const s = snapOf(key);
    const p = key + '.';
    let html = '';
    if (key === 'm2') {
      html += '<section class="card"><h3><span class="ico mort">②</span>2番（後順位）抵当権</h3>' +
        check('m2.enabled', '2番抵当権を設定する', st.m2.enabled, '先順位と後順位の抵当権で設定時の状況が異なる場合（最判平成2・1・22、最判平成19・7・6、大判昭和14・7・26）を検討できます。') +
        (st.m2.enabled ? '<button type="button" class="btn small ghost" data-action="copy-m1">1番設定時の状況を写す</button>' : '') +
        '</section>';
      if (!st.m2.enabled) return html;
    }
    const debtorLabels = { A: 'A', B: 'B', C: 'C', D: 'D', E: 'E（第三者）' };
    html += card('card-mort', 'mort', key === 'm1' ? '①' : '②', (key === 'm1' ? '1番' : '2番') + '抵当権',
      field('抵当権の目的', radios(p + 'target', [['land', '土地'], ['building', '建物'], ['both', '土地・建物（共同抵当）']], s.target)) +
      field('被担保債権の債務者', selectP(p + 'debtor', ['A', 'B', 'C', 'D', 'E'], s.debtor, debtorLabels),
        '抵当権設定者（所有者）以外の者を選ぶと物上保証の事案になります。')
    );

    const landCo = s.landOwners.length > 1;
    const landMort = s.target === 'land' || s.target === 'both';
    let land = field('所有者（複数選択で共有）', personOpts(p + 'landOwners', OWNERS, true, s.landOwners));
    if (landCo && landMort) {
      land += field('抵当権の目的となる持分', personOpts(p + 'landShares', s.landOwners, true, s.landShares || s.landOwners),
        '一部の共有者の持分のみか、全員の持分か。');
    }
    if (landCo) {
      land += check(p + 'coOwnerConsent', '他の土地共有者が法定地上権の発生をあらかじめ容認していたとみられる客観的・外形的事実がある', s.coOwnerConsent,
        '例：他の共有者が持分に基づく使用収益権を事実上放棄し、建物所有者の処分に委ねていた（最判昭和44・11・4）。共有者間の人的関係のみでは足りない（最判平成6・12・20）。');
    }
    land += check(p + 'landRegMismatch', '土地の登記名義が実体と異なる（移転登記未了など）', s.landRegMismatch);
    html += card('card-land', 'land', '土', '土地', land);

    let b = field('設定時の建物', radios(p + 'building', [['exists', '建物あり'], ['constructing', '建築中（未完成）'], ['none', '更地']], s.building));
    if (s.building !== 'exists') {
      b += check(p + 'builderApproved', '抵当権者が建物の築造をあらかじめ承認していた', s.builderApproved);
    }
    if (s.building !== 'none') {
      b += field('所有者（複数選択で共有）', personOpts(p + 'bldgOwners', OWNERS, true, s.bldgOwners));
      const bCo = s.bldgOwners.length > 1;
      if (bCo && (s.target === 'building' || s.target === 'both')) {
        b += field('抵当権の目的となる持分', personOpts(p + 'bldgShares', s.bldgOwners, true, s.bldgShares || s.bldgOwners));
      }
      b += check(p + 'bldgRegMismatch', '建物が未登記、又は登記名義が前主のまま', s.bldgRegMismatch);
      const disjoint = !s.landOwners.some((o) => s.bldgOwners.includes(o));
      if (disjoint) b += check(p + 'relatives', '土地所有者と建物所有者は親子・夫婦の関係にある', s.relatives);
    }
    html += card('card-bldg', 'bldg', '建', '建物', b);
    return html;
  }

  function editorAuction() {
    const a = st.auction;
    let html = '';
    let m = '';
    if (st.m2.enabled) {
      m += field('1番抵当権の帰すう', radios('auction.m1Status', [['alive', '売却時まで存続（売却により消滅）'], ['extinguished', '競売前に弁済・解除等で消滅']], a.m1Status));
      m += field('実行される抵当権', radios('auction.executed', [['m1', '1番抵当権', a.m1Status === 'extinguished'], ['m2', '2番抵当権']], a.executed),
        '売却の対象は、実行される抵当権の目的物になります。');
    } else {
      m += '<p class="hint">実行される抵当権：1番抵当権（目的：' + ({ land: '土地', building: '建物', both: '土地・建物' })[st.m1.target] + '）</p>';
    }
    m += field('売却の手続', radios('auction.procedure', [['mortgage', '担保不動産競売'], ['compulsory', '他の債権者の強制競売'], ['public', '滞納処分による公売']], a.procedure));
    html += card('card-mort', 'mort', '競', '抵当権の実行', m);

    let l = check('auction.ownersUnchanged', '所有者は最後の抵当権設定時から変わっていない', a.ownersUnchanged,
      'チェックを外すと、抵当権設定後の譲渡・相続等による所有者の変動を設定できます。');
    if (!a.ownersUnchanged) l += field('競売直前の土地の所有者', personOpts('auction.landOwners', OWNERS, true, a.landOwners));
    html += card('card-land', 'land', '土', '土地（競売直前）', l);

    let b = field('建物の状況', radios('auction.bldgState', [['same', '設定時の建物が存続'], ['rebuilt', '取壊し・滅失後に再築'], ['gone', '滅失（再築なし）']], a.bldgState));
    if (a.bldgState === 'rebuilt') {
      b += field('新建物の所有者', selectP('auction.newOwner', OWNERS, a.newOwner));
      b += check('auction.newMortgaged', '新建物に、土地の抵当権と同順位の共同抵当権が設定された', a.newMortgaged, '土地・建物の共同抵当後に再築した場合の「特段の事情」（最判平成9・2・14）');
      if (a.newMortgaged) b += check('auction.taxPriority', '新建物の抵当権の被担保債権に優先する国税の交付要求がある', a.taxPriority, '最判平成9・6・5');
      b += check('auction.hardPlanned', '抵当権者が設定当時、堅固建物への建替えを予定して担保評価していた', a.hardPlanned, '最判昭和52・10・11（土地のみの抵当権の場合の地上権の内容）');
    } else if (!a.ownersUnchanged && a.bldgState === 'same') {
      b += field('競売直前の建物の所有者', personOpts('auction.bldgOwners', OWNERS, true, a.bldgOwners));
    }
    html += card('card-bldg', 'bldg', '建', '建物（競売直前）', b);
    return html;
  }

  function editorAfter(res) {
    const a = st.auction;
    let s = '';
    if (res.sold.land) s += field('土地の買受人', personOpts('auction.buyerLand', BUYERS, false, a.buyerLand), '建物所有者自身が土地を買い受けると、所有者を異にするに至りません。');
    if (res.sold.bldg) {
      if (a.bldgState === 'same') s += field('建物の買受人', personOpts('auction.buyerBldg', BUYERS, false, a.buyerBldg));
      else s += '<p class="hint">建物は設定時のものが存続していないため、建物の売却は問題になりません。</p>';
    }
    s += '<p class="hint">売却後：土地 ' + esc(who(res.after.land)) + ' ／ 建物 ' + esc(who(res.after.bldg)) + '</p>';
    let html = card('card-sale', 'sale', '買', '売却の結果', s);
    html += '<div class="empty-note">判定結果は下の「判定結果」欄に表示されます。土地・建物のイラスト上でも、法定地上権の成否を表示しています。</div>';
    return html;
  }

  function renderEditor(res) {
    let html = '';
    if (tab === 'm1' || tab === 'm2') html = editorSnapshot(tab);
    else if (tab === 'auction') html = editorAuction();
    else html = editorAfter(res);
    $('#editor').innerHTML = html;
    if (focusCard) {
      const el = document.getElementById(focusCard);
      if (el) {
        el.classList.add('flash');
        setTimeout(() => el.classList.remove('flash'), 1200);
      }
    }
  }

  // ---------- 結果 ----------
  function refChip(id) {
    const c = J.CASES[id];
    if (!c) return '';
    return '<a class="ref' + (c.kind === 'cited' ? ' cited' : '') + '" href="#case-' + id + '" title="' + esc(c.cite + '：' + c.topic) + '">' + esc(c.short) + '</a>';
  }
  function refList(ids) {
    if (!ids || !ids.length) return '';
    return '<div class="refs">' + ids.map(refChip).join('') + '</div>';
  }

  function renderResult(res) {
    const v = VERDICT[res.verdict];
    let html = '<div class="verdict ' + res.verdict + '"><span class="badge">' + v.badge + '</span><p>' + esc(v.text) +
      '（基準とした抵当権：' + (res.base === 'm1' ? '1番' : '2番') + '抵当権の設定時）</p></div>';

    // 条文の分節表示
    const effOn = res.verdict !== 'ng';
    html += '<div class="article"><h2>民法388条の分節と充足状況</h2><div class="text">';
    J.ARTICLE.segments.forEach((seg) => {
      if (res.reqs[seg.id]) {
        const r = res.reqs[seg.id];
        html += '<span class="seg ' + r.status + '" data-req="' + seg.id + '" title="' + esc(J.REQ_LABELS[seg.id].title + '：' + STATUS_LABEL[r.status]) + '"><sup>' + SEG_NO[seg.id] + '</sup>' + esc(seg.text) + '</span>';
      } else if (seg.id === 'EF') {
        html += '<span class="seg effect ' + (res.verdict === 'ok' ? 'ok' : res.verdict === 'unclear' ? 'unclear' : 'off') + '" data-req="EF"><sup>効果</sup>' + esc(seg.text) + '</span>';
      } else {
        html += '<span class="seg rent' + (effOn ? '' : ' off') + '" data-req="EF">' + esc(seg.text) + '</span>';
      }
    });
    html += '</div><div class="keys"><span><i class="k-ok"></i>充足</span><span><i class="k-ng"></i>非充足</span><span><i class="k-un"></i>要検討（判例上明確でない）</span><span><i class="k-na"></i>判断不要（前提を欠く）</span></div>' +
      '<div class="src">出典：<a href="' + J.ARTICLE.url + '" target="_blank" rel="noopener noreferrer">e-Gov法令検索 民法（明治29年法律第89号）</a></div></div>';

    // 判定の筋道
    html += '<div class="section"><h2>判定の筋道（基準時の決定）</h2><ol class="steps">' +
      res.steps.map((x) => '<li>' + esc(x) + '</li>').join('') +
      res.general.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ol>' + refList(res.stepRefs) + '</div>';

    // 要件表
    html += '<div class="section"><h2>要件ごとの判断</h2><table class="reqs"><thead><tr><th>要件</th><th>条文の文言</th><th>判断</th><th>理由・根拠</th></tr></thead><tbody>';
    ['R1', 'R2', 'R3', 'R4'].forEach((id) => {
      const r = res.reqs[id];
      const seg = J.ARTICLE.segments.find((x) => x.id === id);
      html += '<tr id="row-' + id + '"><td><strong>' + SEG_NO[id] + ' ' + esc(J.REQ_LABELS[id].no) + '</strong><br><span class="muted">' + esc(J.REQ_LABELS[id].title) + '</span></td>' +
        '<td class="phrase">「' + esc(seg.text.replace(/[、。]$/, '')) + '」</td>' +
        '<td class="judg"><span class="pill ' + r.status + '">' + STATUS_LABEL[r.status] + '</span></td>' +
        '<td><ul class="reasons">' + r.reasons.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' +
        (r.notes.length ? '<div class="notes">' + r.notes.map(esc).join('<br>') + '</div>' : '') +
        refList(r.refs) + '</td></tr>';
    });
    html += '</tbody></table></div>';

    // 効果
    html += '<div class="section"><h2>効果' + (res.verdict === 'ng' ? '（不成立の場合の帰結）' : '') + '</h2><ul class="reasons">' +
      res.effect.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' + refList(res.effectRefs) +
      '<p class="muted laws">関係条文：' +
      ['civil388', 'civil389', 'minji59', 'minji81', 'shakuchi2', 'shakuchi10'].map((k) =>
        '<a href="' + J.STATUTES[k].url + '" target="_blank" rel="noopener noreferrer" title="' + esc(J.STATUTES[k].text) + '">' + esc(J.STATUTES[k].name) + '</a>').join('、') + '</p></div>';

    $('#result').innerHTML = '<div class="section result-head"><h2>判定結果</h2></div>' + html;
  }

  // ---------- 判例一覧 ----------
  function renderCases() {
    const byCase = {};
    J.PRESETS.forEach((p) => p.refs.forEach((id) => { (byCase[id] = byCase[id] || []).push(p.id); }));
    const groups = {};
    Object.keys(J.CASES).forEach((id) => {
      const c = J.CASES[id];
      (groups[c.group] = groups[c.group] || []).push(id);
    });
    const order = ['建物の存在', '建物の存在（順位）', '建物の存在（再築）', '建物の存在（移転）', '同一所有者', '同一所有者（基準時）', '同一所有者（設定後の譲渡）', '同一所有者（登記）',
      '同一所有者（順位）', '同一所有者（順位・建物抵当）', '同一所有者（建物共有）', '同一所有者（土地共有）', '抵当権の設定・実行', '効果（存続期間）', '関連（民執81条）'];
    const keys = order.filter((k) => groups[k]).concat(Object.keys(groups).filter((k) => !order.includes(k)));
    let html = '';
    keys.forEach((g) => {
      html += '<div class="case-group"><h3>' + esc(g) + '</h3><table class="ctab"><thead><tr><th>判例</th><th>論点・判示内容</th><th>結論</th><th class="load"></th></tr></thead><tbody>';
      groups[g].forEach((id) => {
        const c = J.CASES[id];
        const pid = (byCase[id] || [])[0];
        html += '<tr id="case-' + id + '"><td class="cite">' + (c.url ? '<a href="' + c.url + '" target="_blank" rel="noopener noreferrer">' + esc(c.cite) + '</a>' : esc(c.cite)) +
          (c.via ? '<span class="via">' + esc(c.via) + '</span>' : '') + '</td>' +
          '<td><strong>' + esc(c.topic) + '</strong><div class="hold">' + esc(c.text) + '</div></td>' +
          '<td class="res"><span class="rtag ' + esc(c.result) + '">' + esc(c.result) + '</span></td>' +
          '<td class="load">' + (pid ? '<button type="button" class="btn small ghost" data-load="' + pid + '">読込</button>' : '') + '</td></tr>';
      });
      html += '</tbody></table></div>';
    });
    $('#caseTable').innerHTML = html;
  }

  function renderPresetSelect() {
    const groups = {};
    J.PRESETS.forEach((p) => { (groups[p.group] = groups[p.group] || []).push(p); });
    let html = '<option value="">（パターンを選択）</option>';
    Object.keys(groups).forEach((g) => {
      html += '<optgroup label="' + esc(g) + '">' + groups[g].map((p) =>
        '<option value="' + p.id + '"' + (currentPreset === p.id ? ' selected' : '') + '>' + esc(p.title) + '</option>').join('') + '</optgroup>';
    });
    $('#preset').innerHTML = html;
  }

  function loadPreset(id) {
    const p = J.PRESETS.find((x) => x.id === id);
    if (!p) return;
    st = p.build();
    currentPreset = id;
    tab = 'after';
    focusCard = null;
    normalize();
    $('#presetInfo').innerHTML = '判例等からの結論：<strong>' + ({ ok: '成立', ng: '不成立', unclear: '要検討' })[p.expect] + '</strong>' +
      (p.refs.length ? '　' + p.refs.map((r) => J.CASES[r] ? J.CASES[r].short : r).join('、') : '');
    renderPresetSelect();
    render();
  }

  // ---------- 描画 ----------
  function render() {
    normalize();
    const res = E.evaluate(st);
    renderTabs();
    renderScene(res);
    renderEditor(res);
    renderResult(res);
  }

  // ---------- イベント ----------
  function onInput(e) {
    const t = e.target;
    const path = t.dataset.path;
    if (!path) return;
    if (t.dataset.member) {
      let cur = getPath(path);
      if (path.endsWith('Shares')) {
        const ownersPath = path.replace('Shares', 'Owners');
        cur = (cur || getPath(ownersPath)).slice();
      } else {
        cur = (cur || []).slice();
      }
      const m = t.dataset.member;
      if (t.checked) { if (!cur.includes(m)) cur.push(m); } else cur = cur.filter((x) => x !== m);
      if (!cur.length) { t.checked = true; return; }
      setPath(path, cur.sort());
    } else if (t.dataset.value !== undefined) {
      setPath(path, t.dataset.value);
    } else if (t.dataset.bool) {
      setPath(path, t.checked);
      if (path === 'm2.enabled' && t.checked) {
        // 2番抵当権を新たに設定する際は、1番設定時の状況を初期値にする
        const en = true;
        st.m2 = Object.assign(clone(st.m1), { enabled: en });
      }
    } else if (t.dataset.select) {
      setPath(path, t.value);
    }
    currentPreset = '';
    $('#presetInfo').textContent = '';
    renderPresetSelect();
    render();
  }

  function onClick(e) {
    const tb = e.target.closest('[data-tab]');
    if (tb) {
      tab = tb.dataset.tab;
      if (tab === 'm2' && !st.m2.enabled) focusCard = null;
      render();
      return;
    }
    const hit = e.target.closest('#scene .hit');
    if (hit) {
      focusCard = hit.dataset.card;
      if (tab === 'after' && focusCard !== 'card-sale') {
        // 売却後の画面で土地・建物を押したときは競売時の設定へ
        tab = 'auction';
      }
      render();
      const el = document.getElementById(focusCard);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    const seg = e.target.closest('.seg[data-req]');
    if (seg) {
      const row = document.getElementById('row-' + seg.dataset.req);
      if (row) {
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        row.classList.add('target');
        setTimeout(() => row.classList.remove('target'), 1500);
      }
      return;
    }
    const act = e.target.closest('[data-action="copy-m1"]');
    if (act) {
      st.m2 = Object.assign(clone(st.m1), { enabled: true });
      render();
      return;
    }
    const ld = e.target.closest('[data-load]');
    if (ld) {
      loadPreset(ld.dataset.load);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  document.addEventListener('change', onInput);
  document.addEventListener('click', onClick);
  $('#preset').addEventListener('change', (e) => { if (e.target.value) loadPreset(e.target.value); });
  $('#reset').addEventListener('click', () => {
    st = E.defaultState(); tab = 'm1'; focusCard = null; currentPreset = '';
    $('#presetInfo').textContent = '';
    renderPresetSelect();
    render();
  });

  renderPresetSelect();
  renderCases();
  render();
})();
