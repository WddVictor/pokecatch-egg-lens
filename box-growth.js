(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchBoxGrowth = factory();
})(typeof self !== "undefined" ? self : this, function () {
  function decode(buffer) {
    const size = new DataView(buffer).getUint32(0, true);
    const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
    const values = new Float32Array(buffer, 4 + size);
    if (meta.format !== 1 || meta.reference !== "R5-neutral" || values.length !== meta.rows * meta.targets.length) {
      throw new Error("养成评分表格式不匹配");
    }
    return { ...meta, values };
  }

  const region = key => key === "kanto2" ? "johto" : key || "kanto";
  const overall = ([boss, under, tower]) => (2 * boss + 2 * under + tower) / 5;
  const order = (a,b) => a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0;
  const byScore = (a,b) => b.points - a.points || order(a,b);

  // Merge one changed individual into the existing sorted roster. Recheck
  // conflicts after insertion, since a different Mega may free other seats.
  function select(sorted, seats, boss, apart, change) {
    const team = [];
    let total = 0, legend = false, i = 0, pending = change;
    while (team.length < seats && (pending || i < sorted.length)) {
      let row;
      if (pending && (i === sorted.length || byScore(pending, sorted[i]) <= 0)) {
        row = pending;
        pending = null;
      } else {
        row = sorted[i++];
        if (row.uid === change?.uid) continue;
      }
      if (boss && legend && row.legend) continue;
      if (team.some(other => other.key === row.key || apart(other,row))) continue;
      team.push(row);
      total += row.points;
      legend ||= row.legend;
    }
    return { team, total };
  }

  function create(data, table, rules) {
    const { forms, targets, values, clientSha } = table;
    const { keyOf, apart } = rules.create({data});
    const width = targets.length;
    const counts = [0,0,0];
    for (const {mode} of targets) counts[mode]++;
    let lastKey, last;
    return function evaluate(save, build) {
      if (clientSha !== data.generated.sha256.client || (build && !clientSha.startsWith(build))) {
        return {error:"评分表与游戏版本不一致，请更新扩展并刷新游戏。"};
      }
      if (!save?.mons?.length) return {error:"还没有可读取的盒子成员。"};
      const linked = !!save.link, to = region(save.link?.to);
      const key = JSON.stringify([linked,to,save.mons.map(m => m && [m.uid,m.id,m.level,m.rank,m.shiny,m.reg])]);
      if (key === lastKey) return last;
      const seen = new Set(), roster = [];
      let missing = 0;
      for (const m of save.mons) {
        if (!m?.uid || seen.has(m.uid)) continue;
        seen.add(m.uid);
        const entry = data.pokemon[m.id], form = forms[m.id], rank = m.rank ?? 0;
        if (!entry || !form || (m.shiny && !form.shiny) || !Number.isInteger(rank) || rank < 0 || rank > 5
            || !Number.isInteger(m.level) || m.level < 1 || m.level > 100) {
          missing++;
          continue;
        }
        const offset = (form.start + (m.shiny ? 6 : 0) + rank) * width;
        roster.push({ uid:m.uid, id:m.id, level:m.level, rank, shiny:!!m.shiny, key:keyOf(m),
          legend:!!(entry.legendary || entry.mythical), side:linked && region(m.reg) === to,
          offset, kind:m.level < 100 ? "level" : "rank", gains:[0,0,0], changes:[] });
      }
      if (!roster.length) return {error:"评分表未覆盖当前盒子中的个体。"};
      const modes = [0,0,0], baselines = [];
      for (let j = 0; j < width; j++) {
        const target = targets[j], mode = target.mode;
        const boss = mode === 0, seats = mode === 1 ? 3 : 6;
        const divisor = seats * counts[mode];
        const side = region(target.region) === to;
        const pool = boss && linked ? roster.filter(m => m.side === side) : roster;
        const sorted = [];
        for (const m of pool) {
          if (m.level !== 100) continue;
          sorted.push({uid:m.uid,id:m.id,shiny:m.shiny,key:m.key,legend:m.legend,points:values[m.offset + j]});
        }
        sorted.sort(byScore);
        // A target can only use one member per ID. Keep the runner-up too
        // because a rank change removes exactly one original individual.
        const copies = new Map();
        let kept = 0;
        for (const row of sorted) {
          const n = copies.get(row.id) || 0;
          if (n === 2) continue;
          copies.set(row.id,n+1);
          sorted[kept++] = row;
        }
        sorted.length = kept;
        const base = select(sorted,seats,boss,apart);
        modes[mode] += base.total / divisor;
        baselines.push({sorted,base,seats,boss,side});
        const cutoff = base.team.length === seats ? base.team[seats-1].points : -1;
        for (const m of pool) {
          const promote = m.kind === "rank";
          if (promote && m.rank === 5) continue;
          const points = values[m.offset + j + (promote ? width : 0)];
          if (points < cutoff && (!promote || !base.team.some(row => row.uid === m.uid))) continue;
          const next = select(sorted,seats,boss,apart,{uid:m.uid,id:m.id,key:m.key,legend:m.legend,points});
          if (next.total === base.total) continue;
          m.gains[mode] += (next.total - base.total) / divisor;
        }
      }
      const unique = new Set(), actions = [];
      for (const row of roster) row.delta = overall(row.gains);
      roster.sort((a,b) => b.delta - a.delta || Number(a.kind === "rank") - Number(b.kind === "rank")
        || b.level - a.level || order(a,b));
      for (const row of roster) {
        if (row.delta <= 0 || actions.length === 3) break;
        const signature = [row.kind,row.id,row.rank,row.shiny,row.side,row.delta].join("/");
        if (unique.has(signature)) continue;
        unique.add(signature);
        // Build explanations only for the three displayed actions.
        const changed = (a,b) => a.filter(m => !b.includes(m)).map(m =>
          ({id:m.id,shiny:m.shiny,uid:m.uid,points:m.points}));
        for (let j=0; j<width; j++) {
          const {sorted,base,seats,boss,side} = baselines[j];
          if (boss && linked && row.side !== side) continue;
          const points = values[row.offset+j+(row.kind === "rank" ? width : 0)];
          const next = select(sorted,seats,boss,apart,{...row,points});
          if (next.total === base.total) continue;
          row.changes.push({target:targets[j], before:changed(base.team,next.team),
            after:changed(next.team,base.team), delta:(next.total-base.total)/seats});
        }
        actions.push({...row,taste:forms[row.id].taste});
      }
      lastKey = key;
      return last = {score:overall(modes), modes, actions, missing, version:table.version};
    };
  }

  const labels = ["首领","地下","对战塔"];
  const stats = {atk:"物攻",def:"物防",spa:"特攻",spd:"特防",spe:"速度"};
  const number = n => n.toFixed(2);
  const signed = n => !n ? "0" : (n > 0 ? "+" : "−") + (Math.abs(n) < .005 ? "<0.01" : number(Math.abs(n)));

  function markup(result, data, esc, build, pokemonButton) {
    if (result.error) return '<p role="status">' + esc(result.error) + '</p>';
    const {score, modes, actions, missing, version} = result;
    const name = m => pokemonButton(m, (m.shiny ? "闪光 " : "") + esc(data.pokemon[m.id]?.name || "#" + m.id));
    const seats = rows => rows.map(m => name(m) + " " + number(m.points)).join("、") || "空位";
    function detail({target,before,after,delta}) {
      const label = target.mode === 0 ? name(target) : esc(target.name);
      return `<li><b>${label} · ${signed(delta)}</b><br>${seats(before)} → ${seats(after)}</li>`;
    }
    function suggestion(row,index) {
      const {kind,level,rank,gains,changes,taste} = row;
      const action = kind === "level" ? "练到 100 级" : `升到 R${rank+1} 并重练至 100 级`;
      const main = gains.indexOf(Math.max(...gains));
      const tasteText = taste ? `推荐口味　喜欢 ${stats[taste[0]]} · 讨厌 ${stats[taste[1]]}` : "";
      return `<details class="growth-item">
        <summary><span class="growth-index">${index+1}</span><span><b>${name(row)}</b>　Lv.${level} · R${rank}
        <small>${action} · ${labels[main]} ${signed(gains[main])}</small></span>
        <strong>${signed(row.delta)}</strong></summary>
        <div class="growth-more">${labels.map((label,i)=>label+" "+signed(gains[i])).join("　")}
        <br>${tasteText}<ul>${changes.map(detail).join("")}</ul></div></details>`;
    }
    return `<div class="growth-head">盒子分 <b>${number(score)}</b>
      ${actions.length ? `<span>完成第 1 项后 → <strong>${number(score + actions[0].delta)}</strong></span>` : ""}</div>
      <div class="growth-modes">${labels.map((label,i)=>`<span>${label} · ${i===2?20:40}%<b>${number(modes[i])}</b></span>`).join("")}</div>
      ${missing ? `<p class="growth-warn">仅评估已覆盖的成员，另有 ${missing} 只缺少评分。</p>` : ""}
      <h3>下一步 <small>按盒子提分排序</small></h3>
      ${actions.map(suggestion).join("") || "<p>练满或升一阶都未能补强当前主力，暂可保留资源。</p>"}
      <p>每项单独估算，收益不能相加。完成后自动重排。未检查材料和耗时。</p>
      <details class="growth-info"><summary>评分说明 · 本地数据 v${esc(version)}${build ? "" : " · 游戏版本未确认"}</summary>
      只看盒子里的满级成员。各首领取 6 席，各地下生态取 3 席，对战塔取 6 席，空位计零。按分选人并检查同队限制，不同目标可复用成员。
      采用 Scorer 的 R5 中性口味基准和标准闪光加成，已喂口味不计分。分数反映主力覆盖，具体胜场和层数可到各玩法做养成对比。</details>`;
  }

  function controller({data,rules,view,active,build,read,load,esc,pokemonButton}) {
    let loading, evaluate, previous, previousBuild;
    return async function show() {
      try {
        if (!evaluate) {
          view.textContent = "正在读取本地评分表…";
          loading ??= load().then(buffer => create(data,decode(buffer),rules));
          evaluate = await loading;
        }
        if (!active()) return;
        const client = build(), result = evaluate(read(),client);
        if (result === previous && client === previousBuild) return;
        view.innerHTML = markup(result,data,esc,client,pokemonButton);
        previous = result;
        previousBuild = client;
      } catch (error) {
        console.warn("养成计划加载失败",error);
        loading = previous = null;
        if (active()) view.textContent = "无法读取养成数据，请点击刷新重试或更新扩展。";
      }
    };
  }

  return {decode,create,controller};
});
