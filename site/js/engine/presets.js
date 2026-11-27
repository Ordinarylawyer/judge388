/*
 * judge388 — 判例・典型パターン
 * expect は、判例・条文から導かれる結論（テストでエンジンの出力と照合する）。
 */
(function (root) {
  'use strict';
  const J = (root.J388 = root.J388 || {});

  function snap(o) { return Object.assign(J.engine.defaultSnapshot(), o || {}); }
  function make(o) {
    const st = J.engine.defaultState();
    if (o.m1) st.m1 = snap(o.m1);
    if (o.m2) st.m2 = Object.assign(snap(o.m2), { enabled: true });
    if (o.auction) Object.assign(st.auction, o.auction);
    return st;
  }

  J.PRESETS = [
    // ---------- 基本型 ----------
    { id: 'p01', group: '基本型', title: '土地のみに抵当権（土地・建物ともA所有）', expect: 'ok', refs: [],
      build: () => make({ m1: { target: 'land' } }) },
    { id: 'p02', group: '基本型', title: '建物のみに抵当権（土地・建物ともA所有）', expect: 'ok', refs: [],
      build: () => make({ m1: { target: 'building' } }) },
    { id: 'p03', group: '基本型', title: '土地・建物の共同抵当、別々の者が買受け', expect: 'ok', refs: ['S37_09_04'],
      build: () => make({ m1: { target: 'both' }, auction: { buyerLand: 'X', buyerBldg: 'Y' } }) },
    { id: 'p04', group: '基本型', title: '共同抵当で同一人が土地・建物を買受け（所有者を異にしない）', expect: 'ng', refs: [],
      build: () => make({ m1: { target: 'both' }, auction: { buyerLand: 'X', buyerBldg: 'X' } }) },
    { id: 'p05', group: '基本型', title: '物上保証：A所有の土地に第三者Eの債務のため抵当権', expect: 'ok', refs: ['H02_01_22'],
      build: () => make({ m1: { target: 'land', debtor: 'E' } }) },
    // ---------- 建物の存在 ----------
    { id: 'p10', group: '建物の存在', title: '更地に抵当権設定後に建物築造（抵当権者の承認あり）', expect: 'ng', refs: ['S51_02_27', 'S47_11_02'],
      build: () => make({ m1: { target: 'land', building: 'none', builderApproved: true } }) },
    { id: 'p11', group: '建物の存在', title: '抵当権設定時に建物が建築中（更地評価）', expect: 'ng', refs: ['S36_02_10'],
      build: () => make({ m1: { target: 'land', building: 'constructing', builderApproved: true } }) },
    { id: 'p12', group: '建物の存在', title: '土地1番抵当時は更地・2番抵当時は建物あり（1番存続）', expect: 'ng', refs: ['S47_11_02'],
      build: () => make({ m1: { target: 'land', building: 'none' }, m2: { target: 'land' }, auction: { executed: 'm2' } }) },
    { id: 'p13', group: '建物の存在', title: '土地のみの抵当権設定後、Aが建物を建て替え', expect: 'ok', refs: ['S10_08_10'],
      build: () => make({ m1: { target: 'land' }, auction: { bldgState: 'rebuilt', newOwner: 'A' } }) },
    { id: 'p14', group: '建物の存在', title: '土地のみの抵当権設定後の建替え（抵当権者が堅固建物を予定して評価）', expect: 'ok', refs: ['S52_10_11'],
      build: () => make({ m1: { target: 'land' }, auction: { bldgState: 'rebuilt', newOwner: 'A', hardPlanned: true } }) },
    { id: 'p15', group: '建物の存在', title: '共同抵当後に再築・新建物に抵当権なし', expect: 'ng', refs: ['H09_02_14'],
      build: () => make({ m1: { target: 'both' }, auction: { bldgState: 'rebuilt', newOwner: 'A', newMortgaged: false, buyerLand: 'X' } }) },
    { id: 'p16', group: '建物の存在', title: '共同抵当後に再築・新建物に同順位の共同抵当（特段の事情）', expect: 'ok', refs: ['H09_02_14'],
      build: () => make({ m1: { target: 'both' }, auction: { bldgState: 'rebuilt', newOwner: 'A', newMortgaged: true, buyerLand: 'X' } }) },
    { id: 'p17', group: '建物の存在', title: '共同抵当後に再築・同順位の共同抵当あり、ただし優先する国税の交付要求', expect: 'ng', refs: ['H09_06_05'],
      build: () => make({ m1: { target: 'both' }, auction: { bldgState: 'rebuilt', newOwner: 'A', newMortgaged: true, taxPriority: true, buyerLand: 'X' } }) },
    { id: 'p18', group: '建物の存在', title: '共同抵当後に再築・新建物は土地賃借人Bが建築', expect: 'ng', refs: ['H09_02_14'],
      build: () => make({ m1: { target: 'both' }, auction: { bldgState: 'rebuilt', newOwner: 'B', buyerLand: 'X' } }) },
    // ---------- 同一所有者（単独所有） ----------
    { id: 'p20', group: '同一所有者', title: '設定時は土地A・建物B、競売時は同一人（A）', expect: 'ng', refs: ['S44_02_14'],
      build: () => make({ m1: { target: 'land', bldgOwners: ['B'] }, auction: { ownersUnchanged: false, landOwners: ['A'], bldgOwners: ['A'] } }) },
    { id: 'p21', group: '同一所有者', title: '土地A・建物Bが親子・夫婦', expect: 'ng', refs: ['S51_10_08'],
      build: () => make({ m1: { target: 'land', bldgOwners: ['B'], relatives: true } }) },
    { id: 'p22', group: '同一所有者', title: '土地に抵当権設定後、建物を第三者Bへ譲渡', expect: 'ok', refs: ['T12_12_14'],
      build: () => make({ m1: { target: 'land' }, auction: { ownersUnchanged: false, landOwners: ['A'], bldgOwners: ['B'] } }) },
    { id: 'p23', group: '同一所有者', title: '建物の移転登記未了（前主名義）のまま土地に抵当権', expect: 'ok', refs: ['S48_09_18'],
      build: () => make({ m1: { target: 'land', bldgRegMismatch: true } }) },
    { id: 'p24', group: '同一所有者', title: '土地の移転登記未了のまま建物に抵当権', expect: 'ok', refs: ['S53_09_29'],
      build: () => make({ m1: { target: 'building', landRegMismatch: true } }) },
    // ---------- 抵当権の順位 ----------
    { id: 'p30', group: '抵当権の順位', title: '土地1番抵当時は別人所有、2番抵当時は同一人（1番存続）', expect: 'ng', refs: ['H02_01_22'],
      build: () => make({ m1: { target: 'land', bldgOwners: ['B'] }, m2: { target: 'land' }, auction: { executed: 'm2' } }) },
    { id: 'p31', group: '抵当権の順位', title: '土地1番抵当時は別人所有、2番抵当時は同一人（1番が競売前に解除で消滅）', expect: 'ok', refs: ['H19_07_06'],
      build: () => make({ m1: { target: 'land', bldgOwners: ['B'] }, m2: { target: 'land' }, auction: { m1Status: 'extinguished', executed: 'm2' } }) },
    { id: 'p32', group: '抵当権の順位', title: '平成19年判決の事案（1番：共同抵当・別人所有、2番：土地のみ・建物共有）', expect: 'ok', refs: ['H19_07_06', 'S46_12_21'],
      build: () => make({ m1: { target: 'both', debtor: 'B', bldgOwners: ['B'] }, m2: { target: 'land', debtor: 'E', bldgOwners: ['A', 'C'] }, auction: { m1Status: 'extinguished', executed: 'm2' } }) },
    { id: 'p33', group: '抵当権の順位', title: '建物1番抵当時は別人所有、2番抵当時は同一人', expect: 'ok', refs: ['S14_07_26'],
      build: () => make({ m1: { target: 'building', debtor: 'B', bldgOwners: ['B'] }, m2: { target: 'building' }, auction: { executed: 'm1' } }) },
    { id: 'p34', group: '抵当権の順位', title: '土地1番抵当時は同一人、その後土地を第三者Bへ譲渡し2番設定', expect: 'ok', refs: ['T12_12_14'],
      build: () => make({ m1: { target: 'land' }, m2: { target: 'land', debtor: 'B', landOwners: ['B'] }, auction: { executed: 'm2' } }) },
    // ---------- 共有 ----------
    { id: 'p40', group: '共有', title: '建物A・B共有、土地A単独所有、土地に抵当権', expect: 'ok', refs: ['S46_12_21'],
      build: () => make({ m1: { target: 'land', bldgOwners: ['A', 'B'] } }) },
    { id: 'p41', group: '共有', title: '建物A・B共有、土地A単独所有、建物に抵当権', expect: 'unclear', refs: ['S46_12_21'],
      build: () => make({ m1: { target: 'building', bldgOwners: ['A', 'B'] } }) },
    { id: 'p42', group: '共有', title: '土地A・B共有、建物A単独、土地のA持分に抵当権', expect: 'ng', refs: ['S29_12_23'],
      build: () => make({ m1: { target: 'land', landOwners: ['A', 'B'], landShares: ['A'] } }) },
    { id: 'p43', group: '共有', title: '土地A・B共有、建物A単独、建物に抵当権（Bの容認なし）', expect: 'ng', refs: ['S44_11_04'],
      build: () => make({ m1: { target: 'building', landOwners: ['A', 'B'] } }) },
    { id: 'p44', group: '共有', title: '土地A・B共有、建物A単独、建物に抵当権（Bの容認を示す客観的事情あり）', expect: 'ok', refs: ['S44_11_04'],
      build: () => make({ m1: { target: 'building', landOwners: ['A', 'B'], coOwnerConsent: true } }) },
    { id: 'p45', group: '共有', title: '平成6年判決の事案（土地A・B・C共有、建物A・D共有、全持分にAの債務のため抵当権）', expect: 'ng', refs: ['H06_12_20'],
      build: () => make({ m1: { target: 'land', landOwners: ['A', 'B', 'C'], bldgOwners: ['A', 'D'], relatives: false } }) },
    { id: 'p46', group: '共有', title: '土地・建物ともA・B共有、土地のA持分に抵当権', expect: 'ng', refs: ['S29_12_23', 'H06_04_07'],
      build: () => make({ m1: { target: 'land', landOwners: ['A', 'B'], bldgOwners: ['A', 'B'], landShares: ['A'] } }) },
    { id: 'p47', group: '共有', title: '土地・建物ともA・B共有、土地の全持分に抵当権', expect: 'unclear', refs: ['H06_12_20'],
      build: () => make({ m1: { target: 'land', landOwners: ['A', 'B'], bldgOwners: ['A', 'B'] } }) },
    // ---------- 実行の態様 ----------
    { id: 'p50', group: '実行の態様', title: '抵当権付き土地を他の債権者が強制競売', expect: 'ok', refs: ['S37_09_04'],
      build: () => make({ m1: { target: 'land' }, auction: { procedure: 'compulsory' } }) },
    { id: 'p51', group: '実行の態様', title: '土地抵当後に建物が滅失し再築されないまま競売', expect: 'ng', refs: [],
      build: () => make({ m1: { target: 'land' }, auction: { bldgState: 'gone' } }) },
    { id: 'p52', group: '実行の態様', title: '土地抵当権の実行で建物所有者A自身が土地を買受け', expect: 'ng', refs: [],
      build: () => make({ m1: { target: 'land' }, auction: { buyerLand: 'A' } }) }
  ];
})(typeof window !== 'undefined' ? window : globalThis);
