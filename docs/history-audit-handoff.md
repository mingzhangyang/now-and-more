# HISTORY_MORE 事实核查：交接说明

范围：`js/data.js` 里的 `HISTORY_MORE`，366 条，每个日期一条，id 形如 `history:MM-DD:2`。
证据索引：`docs/history-sources.json`。本文件说明现状、方法和下一步，供下一轮核查接手。

## 现状（2026-11-28，续核后）

| 状态 | 条数 | 含义 |
|---|---|---|
| verified | 262 | 日期和每个实质说法都有可访问、直接支持的来源 |
| corrected | 6 | 早先的核查改过文字，但没有留下来源，**不等于已核实** |
| uncertain | 20 | 详见索引，含历法、日期冲突和来源无法重开 |
| revision_required | 78 | 详见索引；需修正文案或继续查证，尚未修改网站 |\n| pending | 0 | 还没有可追溯的证据 |

最新一轮：逐条检索剩余 90 条 pending，其中 61 条 verified、23 条 revision_required、6 条 uncertain；无条目保留 pending。这不意味着全部事实都已核实：索引中仍有 78 条需修订、20 条存疑及 6 条旧 corrected 需补证据。网站内容尚未按审计结果修改。\n\n上一轮：并行核查 120 条此前未检索的 pending，其中 82 条 verified、28 条 revision_required、6 条 uncertain、4 条仍 pending 并记录部分证据。独立复核发现 01-15 原 PDF 无法读取，已记录限制并补充可访问的博物馆来源。当前索引 verified 201、revision_required 55、uncertain 14、corrected 6、pending 90。条目内容尚未修改。\n\n上一轮：分四组核查 101 条原 pending，97 条转为 verified、uncertain 或 revision_required，4 条仅找到部分证据，仍为 pending；证据和缺口逐条记录于索引。另独立抽查既有 verified，将 01-14 降为 uncertain（来源本轮不可读取），修复 01-24、06-28 的来源并补强 10-16。当前 verified 119，revision_required 27，uncertain 8，corrected 6，pending 206。核查结果涉及当前卡片问题，但本轮未改站点内容。\n\n上轮：并行核查补充了 27 条 verified（含 01-07），对六条需修订和两条存疑记录保存了证据，具体以索引为准。01-07 的首次商用服务及初始费率已有国会图书馆与 AT&T 材料支持。\n\n此前续核：02-04 补华盛顿故居机构来源，确认全票和唯一性（选举人 2 月 4 日投票，国会 4 月 6 日计票）；01-03 由托尔金遗产管理机构传记核实。\n\n已经做完的：

1. 2026-11-28 之前，6 次内容修正共改了 55 条（PR #16 中的 91e03e4 … be647d4）。
2. 本轮处理完了 8 条 uncertain：
   - **改写 4 条**：01-23、02-16、03-26、03-27。
   - **原样保留并补来源 1 条**：03-30。
   - **整条替换 3 条**，因为原事件拿不出能落到具体日期的证据：
     - 03-12：可口可乐首次装瓶 → 孙中山逝世 / 植树节。
     - 03-28：君士坦丁堡更名 → 法布尔水上飞机首飞。
     - 04-08：发现断臂维纳斯 → 《英法协约》签订。
   - id 不变：替换的是内容，id 仍然永久有效。
3. 索引里原有的来源全部重新打开核对过：
   - **删除**：
     - 01-01 的两个菲律宾链接，与本条无关。
     - 02-16 的 US 2,130,523，1938 年授权，日期不对。
     - 04-29 的 US 1,219,881，1917 年授权，不是这件事。
   - **原标 restricted、这次能打开**：10-25 的两份联合国文件。
   - **改为 unreachable**：olympics.com 从审计环境连不上。
   - 现在每个来源都标明了 `sourceType`、`evidenceStatus`、`provenance: direct_fetch` 和检查日期。
4. 顺手修了一处：03-17 的英文从 “oldest human-made object in space” 收窄为 “still in orbit”。

## 核查方法（照此执行）

- **一条一条核，不要整年重扫。** 每核一条就写进索引，并设 `checkedAt`。没写进索引的核查，下一轮无法知道它做过。
- **verified 的门槛**：至少一个来源能打开、并**直接**写出日期和核心说法（`evidenceStatus: direct`）。只有百科来源也可以，但 `sourceType` 要如实标成 `tertiary`。来源的优先级为：原始文件（专利、法令、决议）> 机构官网（NASA、NARA、诺贝尔奖官网、博物馆）> 学术或媒体 > 维基百科。
- **日期是这张卡片的核心。** 日期只有一个叙事来源、只能确定到年或季节、或者存在争议的，不要硬写：
  - 能改写成不依赖精确日期的说法就改写；
  - 不能就换成同一天无争议的事件，并先查 `HISTORY[MM-DD]` 和其余 `HISTORY_MORE`，避免重复。
  - 儒略历日期要注明。
- **中英文必须一致。** 本轮就发现 03-26 中文写“上万”、英文写 “tens of thousands”。两种语言都要对照来源。
- **“首次 / 唯一 / 最大 / 最古老”这类说法最容易出错。** 来源怎么限定就怎么写，比如“现存在轨最古老”“首次成功的水上飞机”。
- **长度**：目前中文最长 56 字、英文最长 220 字符，改写时不要超过，以免卡片排不下。
- **提交前运行** `node tests/content.test.cjs`。它检查 id、日期，以及与 `HISTORY` 是否重复；不检查事实。
- **抓取提示**：维基、NASA、NARA、govinfo、Google Patents、nobelprize.org、un.org 都能直接抓取，Google Patents 连续请求会被限流。britannica.com、vangoghmuseum.nl、rkd.nl、olympics.com 会被拦截或连不上。

## 下一步（按优先级）

1. **02-04 已完成**：出处见证据索引。
2. 优先处理索引中的 78 条 revision_required 与 20 条 uncertain；再为 6 条 corrected 补证据。核查已覆盖全部条目，但上述状态不是已核实。涉及静态内容改写时，按 README 同步升版和测试。
3. **高风险条目原始名单**：以下为上轮生成的名单，状态已变化，核查前请以索引为准：

   ```
   01-04 01-10* 01-13 01-16 01-17 01-20 01-21 01-24* 01-31 02-09 02-10 02-15 02-17
   03-01 03-04 03-06 03-15 03-18 03-20 03-21 03-31 04-01 04-06 04-12 04-17 04-23
   04-24 05-01 05-06 05-08 05-10 05-12* 05-13 05-15* 05-16 05-24 06-01* 06-04 06-09*
   06-14* 06-18 06-26 06-27 07-02 07-05 07-07 07-08 07-09 07-11 07-14 07-17 07-19
   07-23 07-28 07-31 08-05 08-06 08-12 08-14 08-17 08-26 09-04* 09-05 09-15 09-20
   10-03 10-04 10-05 10-08 10-09* 10-10 10-12* 10-19 10-22* 10-23 10-29 11-06* 11-07
   11-15 11-21 11-23 11-25* 11-26 11-29 12-03* 12-04 12-07 12-10 12-21
   ```

   `*` 表示上轮状态为 corrected，现已过时。名单由关键词正则生成，只用来排优先级。
4. **其余 pending**：多为出生、逝世、开幕等，风险较低，逐月推进即可。
5. **升级来源（可选）**：把只有维基来源的 verified 条目换成原始或机构来源，比如 03-30 梵高可以补梵高博物馆的出处。
6. **PR #16 里其余新增内容还没有做同样的事实核查**：诗（英文 +185、中文 +112）、MATH、SCIENCE、LAND、ART、TALES。建议每个池子先抽查 10–20 条；错误率高的，再仿照这里建索引。

## 索引字段速查

见 `docs/history-sources.json` 中的 `statusDefinitions` 和 `sourceFieldDefinitions`。每条记录：

```json
"history:MM-DD:2": {
  "year": 1910,
  "status": "verified",
  "sources": [{ "publisher": "...", "url": "...", "claim": "这个来源具体支持什么",
                "sourceType": "primary|official|secondary|tertiary",
                "accessStatus": "accessible|restricted|unreachable",
                "accessCheckedAt": "YYYY-MM-DD",
                "evidenceStatus": "direct|partial|unconfirmed",
                "provenance": "direct_fetch" }],
  "notes": "改了什么、为什么；还缺什么",
  "checkedAt": "YYYY-MM-DD"
}
```

替换或改写事件时，同时更新 `year`，并在 `notes` 里写明原事件和替换原因。
