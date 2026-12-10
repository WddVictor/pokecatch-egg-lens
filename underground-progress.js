(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchUndergroundProgress = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // The game stores floor checkpoints in Underground time steps.
  const STEP_MS = 2800;

  function floorAt(slot, time) {
    const checkpoints = slot.res?.at;
    if (!Array.isArray(checkpoints)) return null;
    const elapsed = (time - slot.start) / STEP_MS;
    let floor = 0;
    for (const checkpoint of checkpoints) {
      if (!Number.isFinite(checkpoint)) return null;
      if (checkpoint > elapsed) break;
      floor++;
    }
    return floor;
  }

  function finalFloor(slot) {
    if (Number.isFinite(slot.recalled)) return floorAt(slot, slot.recalled);
    const total = slot.res?.floors;
    return Number.isInteger(total) && total >= 0 ? total : null;
  }

  function read(save, now = Date.now()) {
    const slots = save?.under?.slots;
    if (!Array.isArray(slots)) return [];
    return slots.flatMap((slot, index) => {
      if (!Number.isFinite(slot?.start)) return [];
      const recalled = Number.isFinite(slot.recalled);
      const finished = !recalled && Number.isFinite(slot.end) && now >= slot.end;
      const recorded = finalFloor(slot);
      const result = recalled ? null : recorded;
      const floor = recalled || (finished && recorded !== null) ? recorded : floorAt(slot, now);
      const members = Array.isArray(slot.mons)
        ? slot.mons.flatMap((mon) => Number.isInteger(mon?.id) ? [mon.id] : [])
        : [];
      const bay = Number.isInteger(slot.bay) && slot.bay >= 0 ? slot.bay : index;
      return [{
        bay,
        members,
        floor,
        result,
        status: recalled ? "recalled" : finished ? "finished" : "running",
      }];
    }).sort((left, right) => left.bay - right.bay);
  }

  return { read, finalFloor };
});
