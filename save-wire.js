(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PokecatchSaveWire = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  function isObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
  }

  function tableAt(table, index) {
    return Array.isArray(table) && Number.isInteger(index) && index >= 0 && index < table.length
      ? table[index]
      : undefined;
  }

  function uidTime(uid) {
    return typeof uid === "string" && /^[0-9a-z]{8}/.test(uid)
      ? parseInt(uid.slice(0, 8), 36)
      : NaN;
  }

  function unpackMon(row, regions, places) {
    if (!Array.isArray(row)) return row;
    const mon = { shiny: false };
    if (row[0] != null) mon.uid = row[0];
    if (row[1] != null) mon.id = row[1];
    if (row[2] != null) mon.level = row[2];
    if (row[3] != null) mon.xp = row[3];
    const reg = tableAt(regions, row[4]);
    if (reg !== undefined) mon.reg = reg;
    const where = tableAt(places, row[5]);
    if (where !== undefined) mon.where = where;
    const time = uidTime(row[0]);
    if (Number.isSafeInteger(row[6]) && Math.abs(row[6]) < 1e15 && Number.isSafeInteger(time)) {
      mon.caughtAt = time + row[6];
    }
    if (isObject(row[7])) Object.assign(mon, row[7]);
    return mon;
  }

  function unpackDex(entry, regions) {
    if (!Array.isArray(entry)) return entry;
    const dex = {};
    if (Number.isSafeInteger(entry[2]) && entry[2] >= 0) {
      dex.regs = {};
      for (let index = 0; index < regions.length; index++) {
        if (entry[2] & (1 << index)) dex.regs[regions[index]] = 1;
      }
    }
    if (entry[0] != null) dex.caught = entry[0];
    if (entry[1] != null) dex.firstAt = entry[1];
    if (entry.length > 3 && entry[3] !== null) dex.shiny = entry[3];
    if (entry.length > 4 && entry[4] !== null) dex.n = entry[4];
    return dex;
  }

  function unpack(save) {
    if (!isObject(save) || save.fmt !== 2 || !isObject(save.mz) || !Array.isArray(save.mz.m)) {
      return save;
    }

    const mz = save.mz;
    const regions = Array.isArray(mz.r) ? mz.r : [];
    const places = Array.isArray(mz.w) ? mz.w : [];

    const out = { ...save };
    delete out.fmt;
    delete out.mz;
    out.mons = mz.m.map((row) => unpackMon(row, regions, places));

    if (mz.dx === 1 && isObject(save.dex)) {
      out.dex = {};
      for (const [id, entry] of Object.entries(save.dex)) {
        out.dex[id] = unpackDex(entry, regions);
      }
    }

    if (Array.isArray(mz.s)) {
      out.seen = {};
      for (const id of [...Object.keys(isObject(out.dex) ? out.dex : {}), ...mz.s]) {
        out.seen[id] = true;
      }
    }

    if (Array.isArray(mz.o)) {
      out.pcOrder = mz.o.map((entry) =>
        Number.isInteger(entry) ? (out.mons[entry]?.uid ?? entry) : entry);
    }

    return out;
  }

  return { unpack };
});
