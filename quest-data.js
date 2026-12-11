// Generated from the local PokeCatch client by dev/extract-quests.cjs.
// Client SHA-256 327fba13ff7c8ec11bb2afb34540f287919f84c97739745345d10879146ef207; zh-Hans SHA-256 cf9571d9763c118d1c068223b6352d6a3e8828a854cacf433881bc3e2bbcabfd.
(function (root) {
  const data = {
    version: 1,
    quests: [
    {"id":"axew-nest","card":"axew-nest","name":"牙牙","kind":"static","chapter":72,"place":"吹寄洞穴","species":[610],"art":610,"gift":"axew-nest","phase":null,"weather":null,"skies":null,"chance":null,"after":null,"badgeKey":null,"requires":{"items":[{"key":"axew-fang","amount":10}]},"text":"十颗断牙指向洞穴深处的一个巢穴……牙牙出现了！","order":1},
    {"id":"rotom-tv","card":"rotom-tv","name":"洛托姆","kind":"static","chapter":49,"place":"森之洋馆的电视","species":[479],"art":479,"gift":"rotom-tv","phase":"night","weather":null,"skies":null,"chance":null,"after":null,"badgeKey":null,"requires":{},"text":"森之洋馆的电视自己打开了……一只洛托姆冒了出来！","order":2},
    {"id":"red-gyarados","card":"red-gyarados","name":"红色暴鲤龙","kind":"static","chapter":20,"place":"愤怒之湖","species":[130],"art":130,"gift":"red-gyarados","phase":null,"weather":"storm","skies":null,"chance":null,"after":null,"badgeKey":null,"requires":{},"text":"湖面翻腾起来……一条红色的暴鲤龙怒气冲冲地冒了出来！","order":3,"shiny":true},
    {"id":"rotom-fan","card":"rotom-forms","name":"旋转洛托姆","kind":"static","chapter":49,"place":"山谷发电厂","species":[479],"art":47904,"gift":"rotom-fan","phase":null,"weather":null,"skies":["storm"],"chance":0.25,"after":null,"badgeKey":null,"requires":{"dex":[479]},"text":"风车在雷雨中疯狂转动……一只旋转洛托姆冒了出来！","order":4.1},
    {"id":"rotom-wash","card":"rotom-forms","name":"清洗洛托姆","kind":"static","chapter":52,"place":"213号道路","species":[479],"art":47902,"gift":"rotom-wash","phase":null,"weather":null,"skies":["rain","storm"],"chance":0.25,"after":null,"badgeKey":null,"requires":{"dex":[479]},"text":"雨中，一只清洗洛托姆从湖畔大饭店的洗衣房溜了出来！","order":4.2},
    {"id":"rotom-mow","card":"rotom-forms","name":"切割洛托姆","kind":"static","chapter":52,"place":"自豪的后院","species":[479],"art":47905,"gift":"rotom-mow","phase":"day","weather":null,"skies":null,"chance":0.25,"after":null,"badgeKey":null,"requires":{"dex":[479]},"text":"一只切割洛托姆在自豪的后院的花坛间飞驰！","order":4.3},
    {"id":"rotom-frost","card":"rotom-forms","name":"结冰洛托姆","kind":"static","chapter":55,"place":"217号道路","species":[479],"art":47903,"gift":"rotom-frost","phase":"night","weather":null,"skies":["blizzard"],"chance":0.25,"after":null,"badgeKey":null,"requires":{"dex":[479]},"text":"夜里，一只结冰洛托姆从暴风雪中冒了出来！","order":4.4},
    {"id":"rotom-heat","card":"rotom-forms","name":"加热洛托姆","kind":"static","chapter":65,"place":"227号道路","species":[479],"art":47901,"gift":"rotom-heat","phase":null,"weather":null,"skies":["ash","sun"],"chance":0.25,"after":null,"badgeKey":null,"requires":{"dex":[479]},"text":"一只加热洛托姆从炽热的灰烬中冒了出来！","order":4.5},
    {"id":"egg:636","card":"egg:636","name":"燃烧虫蛋","kind":"egg","locations":[{"chapter":69,"place":"荒野名胜区"}],"species":[636],"art":636,"gift":"egg:636","phase":null,"weather":null,"skies":["sun"],"chance":null,"after":null,"badgeKey":"Maître Unys","requires":{"badgeKey":"Maître Unys"},"text":"在大晴天下，一颗滚烫的蛋从沙中露了出来……它将被送去培育屋孵化！","order":5},
    {"id":"egg:490","card":"egg:490","name":"玛纳霏蛋","kind":"egg","locations":[{"chapter":58,"place":"220号水路"},{"chapter":59,"place":"223号水路"},{"chapter":65,"place":"226号水路"}],"species":[490],"art":490,"gift":"egg:490","phase":null,"weather":null,"skies":null,"chance":null,"after":null,"badgeKey":"Maître Sinnoh","requires":{"badgeKey":"Maître Sinnoh","eggs":20},"text":"宝可梦巡护员看到你多么用心照顾蛋，把一颗蓝色透明的蛋托付给你……它会被送到培育屋孵化！","order":6},
    {"id":"spiritomb","card":"spiritomb","name":"花岩怪","kind":"static","chapter":51,"place":"灵魂之塔","species":[442],"art":442,"gift":"spiritomb","phase":"night","weather":null,"skies":null,"chance":null,"after":null,"badgeKey":null,"requires":{"dex":[92,93,94,200,429,302,353,354,355,356,477,292,425,426,478,479],"items":[{"key":"soul","amount":108}]},"text":"灵魂之塔的108个灵魂苏醒了……花岩怪出现了！","order":7},
    {"id":"marowak-ghost","card":"marowak-ghost","name":"嘎啦嘎啦的幽灵","kind":"static","chapter":4,"place":"宝可梦塔","species":[105],"art":105,"gift":"marowak-ghost","phase":null,"weather":null,"skies":null,"chance":null,"after":"silph-scope","badgeKey":null,"requires":{"gift":"silph-scope"},"text":"嘎啦嘎啦妈妈的幽灵挡在了塔顶！","order":8,"spirit":true,"reward":{"key":"cubone-fuji","choices":[104],"level":30,"text":"L'âme d'Ossatueur s'apaise… M. Fuji te confie son petit."}}
  ],
  };
  if (typeof module === "object" && module.exports) module.exports = data;
  else root.PokecatchQuestData = data;
})(typeof self !== "undefined" ? self : this);
