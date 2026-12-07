const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const data = require("../battle-data.js");
const battle = require("../battle-model.js").create(data);
const engine = require("../battle-engine.js").create({ data, battle });
const underground = require("../underground.js").create({
  data, battle, engine, chapters: require("../dex-source-data.js").chapters,
});

const fixture = path.join(__dirname, "..", "dev", "local", "under-save.json");
const hasFixture = fs.existsSync(fixture);

test("underground parity：三个当前槽位逐项一致", { skip: !hasFixture }, () => {
  const save = JSON.parse(fs.readFileSync(fixture, "utf8"));
  const runs = [41, 42, 43];
  save.under.slots.forEach((slot, index) => {
    const theme = data.underground.THEMES.find((row) => row.key === slot.theme);
    const result = underground.simulate(slot.mons, {
      theme,
      themeKey: slot.theme,
      start: slot.from,
      run: runs[index],
      sentAt: slot.start,
      bay: slot.bay,
    }, save);
    assert.equal(result.floor, slot.res.floors, `slot ${index} floors`);
    assert.equal(result.guards, slot.res.guards, `slot ${index} guards`);
    assert.equal(result.camps, slot.res.camps.filter((floor) => floor <= slot.res.floors + 1).length, `slot ${index} camps`);
    assert.equal(result.lost, slot.res.lost, `slot ${index} lost`);
  });
});
