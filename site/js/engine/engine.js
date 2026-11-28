/*
 * Judge388 — 判定エンジン（UIに依存しない純粋関数）
 *
 * evaluate(state) は、入力された事実関係について民法388条の各要件
 * （R1〜R4）の充足・非充足を判断し、根拠判例とともに返す。
 *
 * 判断の状態: ok（充足） / ng（非充足） / unclear（判例上明確でない＝要検討） / na（判断不要）
 */
(function (root) {
  'use strict';
  const J = (root.J388 = root.J388 || {});

  const OWNERS = ['A', 'B', 'C', 'D'];

  // ---------- 小道具 ----------
  const uniq = (a) => Array.from(new Set(a || [])).sort();
  const sameSet = (a, b) => {
    a = uniq(a); b = uniq(b);
    return a.length === b.length && a.every((x, i) => x === b[i]);
  };
  const inter = (a, b) => uniq(a).filter((x) => uniq(b).includes(x));
  const covers = (target, prop) => target === 'both' || target === prop;
  const who = (arr) => {
    arr = uniq(arr);
    if (arr.length === 0) return '（未設定）';
    return arr.length === 1 ? arr[0] : arr.join('・') + 'の共有';
  };
  const TARGET_LABEL = { land: '土地', building: '建物', both: '土地及び建物（共同抵当）' };
  const RANK = { m1: '1番抵当権', m2: '2番抵当権' };

  function defaultSnapshot() {
    return {
      target: 'land',          // 抵当権の目的：land / building / both
      debtor: 'A',             // 被担保債権の債務者（A〜D、E=第三者）
      building: 'exists',      // 設定時の建物：exists / none（更地） / constructing（建築中）
      builderApproved: false,  // 更地の場合：抵当権者が建物築造を承認していた
      landOwners: ['A'],
      bldgOwners: ['A'],
      landShares: null,        // 土地共有の場合に抵当権の目的となる持分（null=全員分）
      bldgShares: null,        // 建物共有の場合に抵当権の目的となる持分（null=全員分）
      landRegMismatch: false,  // 土地の登記名義が実体と異なる（前主名義等）
      bldgRegMismatch: false,  // 建物が未登記又は前主名義
      relatives: false,        // 土地所有者と建物所有者が親子・夫婦
      coOwnerConsent: false    // 他の土地共有者が法定地上権の発生をあらかじめ容認していた客観的・外形的事実
    };
  }

  function defaultState() {
    const m2 = defaultSnapshot();
    m2.enabled = false;
    return {
      m1: defaultSnapshot(),
      m2: m2,
      auction: {
        m1Status: 'alive',        // alive（競売時まで存続） / extinguished（競売前に消滅）
        executed: 'm1',           // 実行される抵当権
        procedure: 'mortgage',    // mortgage（担保不動産競売） / compulsory（他の債権者の強制競売） / public（滞納処分による公売）
        ownersUnchanged: true,    // 競売直前の所有者は最後の抵当権設定時と同じ
        landOwners: ['A'],
        bldgOwners: ['A'],
        bldgState: 'same',        // same（存続） / rebuilt（取壊し・再築） / gone（滅失）
        newOwner: 'A',            // 再築建物の所有者
        newMortgaged: false,      // 再築建物に土地と同順位の共同抵当権を設定
        taxPriority: false,       // 新建物の抵当権に優先する国税の交付要求
        hardPlanned: false,       // 抵当権者が堅固建物への建替えを予定して担保評価
        buyerLand: 'X',
        buyerBldg: 'Y'
      }
    };
  }

  function mortgages(st) {
    const list = [Object.assign({ key: 'm1', rank: 1 }, st.m1)];
    if (st.m2 && st.m2.enabled) list.push(Object.assign({ key: 'm2', rank: 2 }, st.m2));
    return list;
  }

  function latestSnapshot(st) {
    return st.m2 && st.m2.enabled ? st.m2 : st.m1;
  }

  function auctionOwners(st) {
    const a = st.auction;
    if (a.ownersUnchanged) {
      const s = latestSnapshot(st);
      return { land: uniq(s.landOwners), bldg: uniq(s.bldgOwners) };
    }
    return { land: uniq(a.landOwners), bldg: uniq(a.bldgOwners) };
  }

  function sharesOf(snap, prop) {
    const owners = prop === 'land' ? snap.landOwners : snap.bldgOwners;
    const shares = prop === 'land' ? snap.landShares : snap.bldgShares;
    if (!shares || owners.length <= 1) return uniq(owners);
    const s = inter(shares, owners);
    return s.length ? s : uniq(owners);
  }

  // 売却される持分：設定時に一部持分のみが目的なら、その持分（競売直前にもその者が有する限り）。それ以外は競売直前の所有者全員分
  function soldShares(snap, prop, ownersNow) {
    const shares = prop === 'land' ? snap.landShares : snap.bldgShares;
    if (!shares) return uniq(ownersNow);
    const s = inter(shares, ownersNow);
    return s.length ? s : uniq(ownersNow);
  }

  function req(id) {
    return { id: id, status: 'ok', reasons: [], refs: [], notes: [] };
  }
  function addRefs(r, ids) {
    ids.forEach((id) => { if (!r.refs.includes(id)) r.refs.push(id); });
  }
  function worst(r, status) {
    const order = { ok: 0, na: 0, unclear: 1, ng: 2 };
    if (order[status] > order[r.status]) r.status = status;
    if (r.status === 'ok' && status === 'na') r.status = 'na';
  }

  // ---------- 要件2：同一所有者要件（ある抵当権の設定時のスナップショットについて） ----------
  function evalSameOwner(snap, side, ctx) {
    const r = req('R2');
    const L = uniq(snap.landOwners);
    const B = uniq(snap.bldgOwners);
    const when = ctx.whenLabel;

    if (snap.building !== 'exists') {
      r.status = 'na';
      r.reasons.push(when + 'に建物が存在しないため、同一所有者要件を判断する前提を欠く。');
      return r;
    }
    if (L.length === 0 || B.length === 0) {
      r.status = 'unclear';
      r.reasons.push('土地又は建物の所有者が設定されていない。');
      return r;
    }

    const common = inter(L, B);

    // (1) 別人所有
    if (common.length === 0) {
      r.status = 'ng';
      r.reasons.push(when + '、土地は' + who(L) + '、建物は' + who(B) + 'の所有であり、同一の所有者に属していない。');
      if (snap.relatives) {
        r.reasons.push('両者が親子・夫婦の関係にあっても、別個の所有者である以上、結論は変わらない。');
        addRefs(r, ['S51_10_08']);
      }
      if (ctx.laterSame) {
        r.reasons.push('その後、競売時までに土地と建物が同一人に帰属していても、設定時を基準とする以上、要件を充たさない。');
        addRefs(r, ['S44_02_14']);
      }
      if (ctx.laterMortgageSame && side === 'land') {
        r.reasons.push('後順位抵当権の設定時には同一人所有であったが、売却により消滅する最先順位の抵当権の設定時を基準とするため、成立しない。');
        addRefs(r, ['H02_01_22']);
      }
      if (!r.refs.length) addRefs(r, ['S44_02_14']);
      r.notes.push('土地利用関係は、抵当権設定前からの約定の利用権（借地権等）の存否・対抗力の問題として別途検討することになる。');
      return r;
    }

    // (2) 双方単独所有・同一人
    if (L.length === 1 && B.length === 1) {
      r.reasons.push(when + '、土地・建物とも' + L[0] + 'の単独所有であり、同一の所有者に属する。');
      registrationNotes(r, snap, side);
      return r;
    }

    // (3) 土地単独所有・建物共有（土地所有者が建物共有者の一人）
    if (L.length === 1 && B.length > 1) {
      if (side === 'land') {
        r.reasons.push(when + '、土地は' + L[0] + 'の単独所有、建物は' + who(B) + '。建物共有者の一人が敷地を単独所有する場合、土地の抵当権実行により建物共有者全員のために法定地上権が成立する。');
        addRefs(r, ['S46_12_21']);
        if (ctx.baseKey === 'm2' && ctx.m1Gone) addRefs(r, ['H19_07_06']);
      } else {
        r.status = 'unclear';
        r.reasons.push(when + '、土地は' + L[0] + 'の単独所有、建物は' + who(B) + '。建物側の抵当権が実行される場合について、直接判断した最高裁判例は見当たらない。');
        r.reasons.push('土地所有者は他の建物共有者のためにも土地の利用を認めているとする最判昭和46・12・21の理由付けからは、成立する方向に働くと考えられるが、判例上は未確定である。');
        addRefs(r, ['S46_12_21']);
      }
      registrationNotes(r, snap, side);
      return r;
    }

    // (4) 土地共有
    const landShares = sharesOf(snap, 'land');
    const allLandShares = sameSet(landShares, L);
    r.reasons.push(when + '、土地は' + who(L) + '、建物は' + who(B) + 'であり、土地共有者の一部（' + common.join('・') + '）についてのみ388条の事由がある。');
    if (snap.coOwnerConsent) {
      r.reasons.push('他の土地共有者が、その持分に基づく使用収益権を事実上放棄して法定地上権の発生をあらかじめ容認していたとみることができる客観的・外形的事実がある（入力による）ため、例外的に成立し得る。');
      addRefs(r, ['S44_11_04', 'H06_12_20']);
      worst(r, 'ok');
      return r;
    }
    if (side === 'land' && allLandShares && sameSet(L, B)) {
      r.status = 'unclear';
      r.reasons.push('土地・建物が同じ者らの共有で、土地共有者全員の持分に抵当権が設定されている。この場合を直接判断した最高裁判例は見当たらない（最判平成6・12・20の補足意見が問題点を指摘している）。特段の事情の有無を個別に検討する必要がある。');
      addRefs(r, ['H06_12_20', 'S29_12_23']);
      return r;
    }
    r.status = 'ng';
    if (side === 'land') {
      if (allLandShares) {
        r.reasons.push('土地共有者全員が共同して各持分に抵当権を設定していても、その事実のみから他の共有者が法定地上権の発生を容認していたとはいえない。');
        addRefs(r, ['H06_12_20']);
      } else {
        r.reasons.push('抵当権の目的は' + landShares.join('・') + 'の土地持分にとどまり、他の共有者の持分まで地上権の負担を受けるいわれはない。');
        addRefs(r, ['S29_12_23']);
        if (sameSet(L, B)) addRefs(r, ['H06_04_07']);
      }
    } else {
      r.reasons.push('共有地上の共有者の一人の建物が競売されても、他の共有者の容認がない限り、共有土地に法定地上権は成立しない。');
      addRefs(r, ['S29_12_23', 'S44_11_04']);
    }
    addRefs(r, ['H06_12_20']);
    return r;
  }

  function registrationNotes(r, snap, side) {
    if (side === 'land' && snap.bldgRegMismatch) {
      r.reasons.push('建物が未登記又は前主名義のままでも、実体上同一人の所有であれば成立を妨げない。');
      addRefs(r, ['S48_09_18', 'S50_07_11']);
    }
    if (side === 'building' && snap.landRegMismatch) {
      r.reasons.push('土地の所有権移転登記が未了でも、実体上同一人の所有であれば成立を妨げない。');
      addRefs(r, ['S53_09_29']);
    }
    if (side === 'land' && snap.landRegMismatch) {
      r.notes.push('土地の登記名義の不一致は、実体上の所有関係により判断する（同一所有者要件は実体上の所有で判断するのが判例の立場。最判昭和48・9・18、最判昭和53・9・29参照）。');
    }
    if (side === 'building' && snap.bldgRegMismatch) {
      r.notes.push('建物の登記名義の不一致は、実体上の所有関係により判断する（最判昭和48・9・18、最判昭和53・9・29参照）。');
    }
  }

  // 建物存在要件・同一所有者要件がそのスナップショットで（暫定的に）充たされるか
  function quickOk(m, ctx) {
    if (m.building !== 'exists') return false;
    const r = evalSameOwner(m, 'building', Object.assign({}, ctx, { whenLabel: '' }));
    return r.status !== 'ng';
  }

  // ---------- 本体 ----------
  function evaluate(st) {
    const a = st.auction;
    const ms = mortgages(st);
    const m1Gone = !!(st.m2 && st.m2.enabled && a.m1Status === 'extinguished');
    const alive = ms.filter((m) => !(m.key === 'm1' && m1Gone));
    const steps = [];
    const general = [];

    // --- 実行される抵当権・売却対象 ---
    let exec = alive.find((m) => m.key === a.executed) || alive[0];
    if (exec.key !== a.executed) {
      general.push('1番抵当権は競売前に消滅しているため、2番抵当権の実行として判定した。');
    }
    const sold = { land: covers(exec.target, 'land'), bldg: covers(exec.target, 'building') };
    const soldLabel = sold.land && sold.bldg ? '土地及び建物' : sold.land ? '土地' : '建物';
    steps.push('実行されるのは' + RANK[exec.key] + '（目的：' + TARGET_LABEL[exec.target] + '）であり、売却の対象は' + soldLabel + 'である。');

    const owners = auctionOwners(st);

    // --- 基準となる抵当権（基準時）の決定 ---
    let base;
    let side;
    const baseRefs = [];
    if (sold.land) {
      side = 'land';
      const landMs = alive.filter((m) => covers(m.target, 'land'));
      base = landMs[0];
      if (landMs.length > 1) {
        steps.push('土地には' + landMs.map((m) => RANK[m.key]).join('・') + 'があり、売却により全て消滅する（民事執行法59条1項）。要件充足の有無は、売却により消滅する最先順位の抵当権である' + RANK[base.key] + 'の設定時を基準に判断する。');
        baseRefs.push('H02_01_22');
      } else if (m1Gone && base.key === 'm2') {
        steps.push('1番抵当権は競売前に消滅しているから、その設定時にさかのぼる理由はなく、売却により消滅する最先順位の抵当権である2番抵当権の設定時を基準に判断する。');
        baseRefs.push('H19_07_06');
      } else {
        steps.push('要件充足の有無は、' + RANK[base.key] + 'の設定時を基準に判断する。');
      }
    } else {
      side = 'building';
      const bMs = alive.filter((m) => covers(m.target, 'building'));
      const ctxQ = { baseKey: null, m1Gone: m1Gone };
      const okOne = bMs.find((m) => quickOk(m, ctxQ));
      base = okOne || bMs[0];
      if (bMs.length > 1) {
        steps.push('建物には' + bMs.map((m) => RANK[m.key]).join('・') + 'がある。建物の抵当権の場合、先順位抵当権設定時に要件を欠いても後順位抵当権設定時に充たしていれば成立するとされており（大判昭和14・7・26。最判平成2・1・22は土地の場合と区別）、本件では' + RANK[base.key] + 'の設定時を基準に判断する。');
        baseRefs.push('S14_07_26', 'H02_01_22');
      } else if (m1Gone && base.key === 'm2') {
        steps.push('1番抵当権は競売前に消滅しているから、2番抵当権の設定時を基準に判断する。');
        baseRefs.push('H19_07_06');
      } else {
        steps.push('要件充足の有無は、' + RANK[base.key] + 'の設定時を基準に判断する。');
      }
    }
    const baseLabel = RANK[base.key] + '設定時';
    const other = ms.find((m) => m.key !== base.key);

    // ---------- R1 建物存在要件 ----------
    const R1 = req('R1');
    if (base.building === 'none') {
      R1.status = 'ng';
      R1.reasons.push(baseLabel + '、土地上に建物は存在しなかった（更地）。抵当権設定後に築造された建物のためには法定地上権は成立しない。');
      addRefs(R1, ['S51_02_27']);
      if (base.builderApproved) {
        R1.reasons.push('抵当権者が建物の築造をあらかじめ承認していても、結論は変わらない。');
        addRefs(R1, ['S47_11_02', 'S36_02_10']);
      }
      if (other && other.building === 'exists' && base.key === 'm1') {
        R1.reasons.push('後順位抵当権の設定時には建物が存在していても、土地は先順位抵当権設定当時の状態で競売されるべきものであるから、成立しない。');
        addRefs(R1, ['S47_11_02']);
      }
      R1.notes.push('民法389条により、抵当権者は土地とともに建物を一括して競売することができる（優先権は土地の代価についてのみ）。');
    } else if (base.building === 'constructing') {
      R1.status = 'ng';
      R1.reasons.push(baseLabel + '、建物は未完成であった。判例は、建物が未完成で更地としての評価に基づき抵当権が設定されたことが明らかな事案で、抵当権者の承認があっても388条の適用を否定している。');
      R1.notes.push('同判決は「更地としての評価に基き抵当権を設定したことが明らか」な事案についての判断であり、工事の進捗や担保評価の実情によっては、なお個別の検討の余地がある。');
      addRefs(R1, ['S36_02_10']);
    } else {
      R1.reasons.push(baseLabel + '、土地上に建物が存在していた。');
      if (m1Gone && base.key === 'm2' && st.m1.building !== 'exists' && covers(st.m1.target, 'land') && side === 'land') {
        R1.status = 'unclear';
        R1.reasons.push('ただし1番抵当権設定時は更地であった。先順位抵当権が競売前に消滅した場合に後順位抵当権の設定時を基準とする最判平成19・7・6は同一所有者要件についての判断であり、建物存在要件について同様に解してよいかを直接判断した最高裁判例は見当たらない。同判決の理由付け（消滅した抵当権の設定時にさかのぼる理由はない）からは成立方向と考えられる。');
        addRefs(R1, ['H19_07_06', 'S47_11_02']);
      }
      // 競売時の建物の状況
      if (a.bldgState === 'gone') {
        R1.status = 'ng';
        R1.reasons.push('しかし、売却時には建物が滅失しており、法定地上権によって保護すべき建物が存在しない。');
      } else if (a.bldgState === 'rebuilt') {
        if (base.target === 'land') {
          const landOwnerAtBase = uniq(base.landOwners);
          if (landOwnerAtBase.includes(a.newOwner)) {
            R1.reasons.push('抵当権は土地のみに設定されており、その後建物が建て替えられた場合でも、旧建物の範囲内で法定地上権が成立する。');
            addRefs(R1, ['S10_08_10', 'H09_02_14']);
            R1.notes.push('大判昭和10・8・10は、旧建物が土地競売の際まだ朽廃に至らないものであったことを前提に、旧建物所有のためと同一の範囲で地上権を認めている。');
            if (a.hardPlanned) {
              R1.reasons.push('抵当権者が設定当時に堅固建物への建替えを予定して担保価値を算定していたときは、新建物（堅固建物）の所有を目的とする法定地上権の成立を妨げない。');
              addRefs(R1, ['S52_10_11']);
            }
          } else {
            R1.status = 'unclear';
            R1.reasons.push('抵当権は土地のみに設定されているが、新建物は土地所有者以外の者（' + a.newOwner + '）が築造したものである。土地のみの抵当権で旧建物と同一の範囲での成立を認めた大判昭和10・8・10は、土地所有者が改築した事案であり、第三者が新築した場合を直接判断した最高裁判例は見当たらない。');
            addRefs(R1, ['S10_08_10', 'H09_02_14']);
          }
        } else if (base.target === 'both') {
          const sameOwner = owners.land.includes(a.newOwner);
          if (sameOwner && a.newMortgaged) {
            if (a.taxPriority) {
              R1.status = 'ng';
              R1.reasons.push('新建物に土地の抵当権と同順位の共同抵当権が設定されたが、新建物の抵当権の被担保債権に優先する国税の交付要求がされているため、新建物のための法定地上権は成立しない。');
              addRefs(R1, ['H09_06_05', 'H09_02_14']);
            } else {
              R1.reasons.push('土地・建物の共同抵当後に建物が再築されたが、新建物の所有者が土地所有者と同一で、かつ新建物について土地の抵当権と同順位の共同抵当権が設定されている（特段の事情）。');
              addRefs(R1, ['H09_02_14']);
            }
          } else {
            R1.status = 'ng';
            R1.reasons.push('土地・建物に共同抵当権が設定された後に建物が取り壊されて再築された。抵当権者は土地・建物全体の担保価値を把握しており、建物が取り壊されたときは更地としての担保価値を把握しようとするのが合理的意思であるから、特段の事情（新建物の所有者が土地所有者と同一で、かつ新建物に同順位の共同抵当権が設定されたこと等）がない限り成立しない。');
            if (!sameOwner) R1.reasons.push('本件では新建物の所有者（' + a.newOwner + '）が土地所有者（' + who(owners.land) + '）と異なる。');
            else R1.reasons.push('本件では新建物に同順位の共同抵当権が設定されていない。');
            addRefs(R1, ['H09_02_14', 'H10_07_03']);
          }
        } else {
          R1.status = 'na';
          R1.reasons.push('抵当権の目的である旧建物は滅失しているため、建物の抵当権は消滅しており、この抵当権の実行は問題とならない（要件3参照）。');
        }
      } else {
        R1.reasons.push('売却時まで同じ建物が存続している。');
      }
    }

    // ---------- R2 同一所有者要件 ----------
    let R2;
    if (base.building !== 'exists') {
      R2 = req('R2');
      R2.status = 'na';
      R2.reasons.push(baseLabel + 'に建物が存在しないため、判断の前提を欠く。');
    } else {
      const laterSame = inter(owners.land, owners.bldg).length > 0 &&
        inter(base.landOwners, base.bldgOwners).length === 0;
      const laterMortgageSame = !!(other && other.key !== base.key && other.rank > base.rank &&
        covers(other.target, 'land') && other.building === 'exists' &&
        inter(other.landOwners, other.bldgOwners).length > 0);
      R2 = evalSameOwner(base, side, {
        whenLabel: baseLabel,
        laterSame: laterSame,
        laterMortgageSame: laterMortgageSame,
        baseKey: base.key,
        m1Gone: m1Gone
      });
      if (m1Gone && base.key === 'm2' && R2.status === 'ok' && st.m1.building === 'exists' &&
          inter(st.m1.landOwners, st.m1.bldgOwners).length === 0) {
        R2.reasons.push('1番抵当権の設定時には同一所有者ではなかったが、1番抵当権は競売前に消滅しており、2番抵当権の設定時に同一所有者であるから要件を充たす。');
        addRefs(R2, ['H19_07_06']);
      }
      if (side === 'building' && base.key === 'm2' && st.m1.building === 'exists' && !m1Gone &&
          covers(st.m1.target, 'building') && inter(st.m1.landOwners, st.m1.bldgOwners).length === 0 &&
          R2.status !== 'ng') {
        R2.reasons.push('建物の1番抵当権設定時は別人所有であったが、2番抵当権設定時に同一所有者であれば成立する（建物抵当の場合）。');
        addRefs(R2, ['S14_07_26', 'H02_01_22']);
      }
    }

    // ---------- R3 抵当権の設定 ----------
    const R3 = req('R3');
    R3.reasons.push(TARGET_LABEL[base.target] + 'に' + RANK[base.key] + 'が設定されている。');
    if (base.target === 'both') {
      R3.reasons.push('土地・建物の双方が抵当権の目的とされた場合（共同抵当）にも388条の適用は妨げられない。');
      addRefs(R3, ['S37_09_04']);
    }
    // 物上保証
    const mortgagedOwners = uniq([].concat(
      covers(base.target, 'land') ? sharesOf(base, 'land') : [],
      covers(base.target, 'building') ? sharesOf(base, 'building') : []
    ));
    if (!mortgagedOwners.includes(base.debtor)) {
      R3.reasons.push('被担保債権の債務者は' + (base.debtor === 'E' ? '第三者E' : base.debtor) + 'であり、抵当権設定者（' + mortgagedOwners.join('・') + '）は物上保証人である。388条は「抵当権が設定され」とのみ定め、債務者が誰であるかを要件としていない。判例も、第三者の債務のために設定された抵当権について法定地上権の成否を判断している（最判平成2・1・22の事案は第三者の会社の債務、最判平成6・12・20の事案は土地共有者の一人の債務）。');
      addRefs(R3, ['H02_01_22', 'H06_12_20']);
    }
    if (covers(base.target, 'land') && uniq(base.landOwners).length > 1 && !sameSet(sharesOf(base, 'land'), base.landOwners)) {
      R3.notes.push('抵当権の目的は土地の' + sharesOf(base, 'land').join('・') + '持分である。');
    }
    if (covers(base.target, 'building') && uniq(base.bldgOwners).length > 1 && !sameSet(sharesOf(base, 'building'), base.bldgOwners)) {
      R3.notes.push('抵当権の目的は建物の' + sharesOf(base, 'building').join('・') + '持分である。');
    }
    if (base.target === 'building' && sold.bldg && !sold.land && a.bldgState !== 'same') {
      R3.status = 'ng';
      R3.reasons.push('抵当権の目的である旧建物が' + (a.bldgState === 'gone' ? '滅失' : '取り壊され') + 'ており、建物の抵当権は目的物の消滅により消滅するから、その実行を前提とする388条の適用はない（新建物に新たに抵当権が設定された場合は、その抵当権を基準に別途判断する）。');
    }

    // ---------- R4 実行により所有者を異にするに至ったこと ----------
    const R4 = req('R4');
    const procLabel = { mortgage: '抵当権者の申立てによる担保不動産競売', compulsory: '他の債権者の申立てによる強制競売', public: '国税滞納処分による公売' }[a.procedure];
    R4.reasons.push('売却の手続は' + procLabel + 'である。');
    if (a.procedure === 'compulsory') {
      R4.reasons.push('抵当権の目的不動産が他の債権者の強制競売により売却された場合も、抵当権は売却により消滅し（民事執行法59条1項）、388条の「実行」による場合と同視される（388条の競売には強制競売も含むとした大判大正3・4・14を最判昭和37・9・4が引用）。なお、民事執行法81条の適用も問題となる。');
      addRefs(R4, ['S37_09_04']);
    } else if (a.procedure === 'public') {
      R4.reasons.push('土地・建物が同時に抵当権の目的となった場合に滞納処分による公売がされたときも、388条が類推適用される（昭和34年改正前の国税徴収法下の事案）。');
      addRefs(R4, ['S37_09_04']);
      R4.notes.push('国税徴収法127条（法定地上権等の設定）との関係にも留意（国税徴収法基本通達第127条関係参照）。');
    }

    const rebuilt = a.bldgState === 'rebuilt';
    const bldgBefore = rebuilt ? [a.newOwner] : owners.bldg;
    let landAfter = owners.land;
    let bldgAfter = bldgBefore;
    if (sold.land) {
      const sh = soldShares(exec, 'land', owners.land);
      const rest = owners.land.filter((o) => !sh.includes(o));
      landAfter = uniq(rest.concat([a.buyerLand]));
    }
    if (sold.bldg && !rebuilt) {
      const sh = soldShares(exec, 'building', owners.bldg);
      const rest = owners.bldg.filter((o) => !sh.includes(o));
      bldgAfter = uniq(rest.concat([a.buyerBldg]));
    }
    const beforeDiffer = inter(owners.land, bldgBefore).length === 0;
    if (sameSet(landAfter, bldgAfter)) {
      R4.status = 'ng';
      R4.reasons.push('売却後も、土地（' + who(landAfter) + '）と建物（' + who(bldgAfter) + '）の所有者は同一であり、所有者を異にするに至っていない。土地利用権を擬制する必要がない。');
    } else {
      R4.reasons.push('売却後、土地は' + who(landAfter) + '、建物は' + who(bldgAfter) + 'の所有となり、所有者を異にするに至った。');
      if (beforeDiffer && R2.status !== 'ng' && base.building === 'exists') {
        R4.reasons.push('抵当権設定後、競売前に土地又は建物が譲渡されて既に所有者を異にしていた場合も、設定時に同一所有者であれば成立を妨げない。');
        addRefs(R4, ['T12_12_14']);
      }
    }

    // ---------- 総合判断 ----------
    const reqs = { R1: R1, R2: R2, R3: R3, R4: R4 };
    const statuses = Object.values(reqs).map((r) => r.status);
    let verdict;
    if (statuses.includes('ng')) verdict = 'ng';
    else if (statuses.includes('unclear')) verdict = 'unclear';
    else if (statuses.includes('na')) verdict = 'ng';
    else verdict = 'ok';

    // ---------- 効果 ----------
    const effect = [];
    const effectRefs = [];
    if (verdict !== 'ng') {
      effect.push('土地（売却後の所有者：' + who(landAfter) + '）について、建物（所有者：' + who(bldgAfter) + '）のために地上権が設定されたものとみなされる（388条前段）。');
      if (uniq(bldgAfter).length > 1) {
        effect.push('建物が共有の場合、法定地上権は建物共有者全員のために成立する。');
        effectRefs.push('S46_12_21');
      }
      if (rebuilt && base.target === 'land') {
        effect.push(a.hardPlanned
          ? '地上権の内容は、抵当権者が予定していた新建物（堅固建物）を基準とする。'
          : '地上権の内容（範囲）は、抵当権設定当時の旧建物を基準とする。');
        effectRefs.push(a.hardPlanned ? 'S52_10_11' : 'S10_08_10');
      }
      effect.push('地代は、当事者の請求により、裁判所が定める（388条後段）。');
      effect.push('建物の所有を目的とする地上権であるから、借地借家法上の「借地権」（同法2条1号）に当たり、借地権者が登記された建物を所有するときは第三者に対抗できる（同法10条1項）。');
      effect.push('存続期間について、借地法時代の判例は借地法を適用している。');
      effectRefs.push('S49_02_26');
    } else {
      effect.push('法定地上権は成立しない。建物所有者は、他に土地買受人等に対抗できる占有権原がない限り、建物収去・土地明渡しを求められ得る。');
      if (base.building === 'none') effect.push('更地に抵当権設定後に築造された建物については、民法389条の一括競売が問題となる。');
    }

    return {
      verdict: verdict,
      reqs: reqs,
      base: base.key,
      side: side,
      sold: sold,
      steps: steps,
      stepRefs: baseRefs,
      general: general,
      effect: effect,
      effectRefs: effectRefs,
      after: { land: landAfter, bldg: bldgAfter },
      before: { land: owners.land, bldg: bldgBefore }
    };
  }

  J.engine = {
    OWNERS: OWNERS,
    defaultSnapshot: defaultSnapshot,
    defaultState: defaultState,
    evaluate: evaluate,
    auctionOwners: auctionOwners,
    who: who,
    uniq: uniq
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = J;
})(typeof window !== 'undefined' ? window : globalThis);
