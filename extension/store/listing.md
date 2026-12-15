# Chrome Web Store listing / 商店信息

The images are not committed. Generate them when the store listing needs new ones:

```bash
node scripts/build-extension.mjs && node scripts/store-assets.cjs   # → dist/store/
```

The cards are drawn at random, so each run gives a different set; edit `SHOTS` in `scripts/store-assets.cjs` to choose cards, language, theme and clock style.

| File | Store slot | Size |
|---|---|---|
| `dist/store/1-meanwhile-en.png` … `5-almanac-dark-zh.png` | Screenshots (up to 5) | 1280×800 |
| `dist/store/promo-small-440x280.png` | Small promo tile | 440×280 |
| `dist/store/promo-marquee-1400x560.png` | Marquee promo tile (optional) | 1400×560 |
| `extension/icons/icon-128.png` | Store icon | 128×128 |

### Promo video / 推广视频

The listing takes a YouTube link, not a file. Record the video from the built extension, upload it to YouTube (public or unlisted; add music there from the YouTube Audio Library if wanted), and paste the link into the Promo video field:

```bash
node scripts/build-extension.mjs && node scripts/promo-video.cjs   # → dist/store/promo-1080p.mp4
```

About 43 s, 1920×1080, 30 fps, no sound: title card, the Chinese paper clock with several cards, the five clock styles, English in dark mode, an end card. Needs Playwright with Chromium and `ffmpeg` on the PATH. The storyboard (scenes, captions, cards) is at the end of `scripts/promo-video.cjs`; card items are random, so each recording differs. / 商店只接受 YouTube 链接：录好后传到 YouTube，再把链接填进 Promo video。

## Category / 类别

Productivity (or Lifestyle).

## Short description / 简短说明

Taken from `manifest.json` (≤132 characters):

> 时间是确定的，下一块是什么，不确定。A precise clock on every new tab, and below it, something random every minute.

## Detailed description — 中文

此时，还有：把新标签页变成一座一秒不差的钟，和一张每分钟随机换一次的卡片。

时间是确定的，下一块是什么，不确定。先按权重抽类别，再在类别里抽一条，所以你连下一张会来什么种类的东西都不知道：

· 与此同时：世界某座城市此刻的当地时间、日出日落，配一只带夜半球的小地球
· 一首诗：中英文公版诗
· 历史上的今天、一个念头、七十二候、黄历、纯偶然的骰子与硬币……
· 写一句：留下一句心得或备忘，日后它会像其他卡片一样随机回来；选了日子的，会在那天准时送达

五种时钟样式（宣纸大字、极简、表盘、翻页、竖排），中英双语，深浅色跟随系统。中文模式附农历与节气，均在本地计算。

不需要账号，不做统计，不申请任何权限。你写下的内容只存在这台设备上。

## Detailed description — English

Now, and More turns the new tab into a clock that is exactly right, and a card below it that changes every minute.

The time is certain; what comes next is not. A category is drawn by weight, then an item inside it, so you never know even what kind of thing comes next:

· Meanwhile: the local time, sunrise and sunset somewhere in the world, with a small globe showing the night side
· A poem, in Chinese or English, from the public domain
· On this day, a thought, the 72 micro-seasons, pure chance — dice, coins, a card from the deck
· Add a note: write a line for yourself; it comes back at random like any other card, or on the day you choose

Five clock styles (paper, minimal, analog, flip, vertical), bilingual Chinese/English, light and dark following your system. The Chinese mode adds the lunar calendar and solar terms, computed on your device.

No account, no analytics, no permissions. What you write stays on this device.

## Privacy practices tab / 隐私权规范

- **Single purpose / 单一用途**: Replaces the new-tab page with a clock and a randomly changing card. / 用一座时钟和一张随机卡片替换新标签页。
- **Permissions / 权限**: none requested. / 不申请任何权限。
- **Remote code / 远程代码**: No. All scripts are in the package. / 否，所有脚本都在安装包内。
- **Data collection / 数据收集**: none of the listed categories. The news card fetches a public headline list from the project's own endpoint (`now-and-more.orangely.workers.dev`) without cookies or identifiers; notes and settings are stored only in the browser (localStorage / IndexedDB). / 不收集任何列出的数据类别。新闻卡从本项目自己的接口取公开标题列表，不带 Cookie 或标识；笔记与设置只存在浏览器本地。
  - If the illustrated night-sky card is shown and the user allows location in Chrome's prompt, the position is used on the device to draw the local sky and is never sent anywhere. Declare "Location" only if the reviewer asks; it is not collected or transmitted. / 天象插画在用户同意定位后仅在本地使用位置，不外传。
- **Privacy policy URL / 隐私政策链接**: `https://now.orangely.xyz/privacy.html`

## Support URL / 支持网址

Store listing → Support URL: `https://now.orangely.xyz/support.html` (contact email and GitHub Issues, plus an FAQ). / 联系邮箱、GitHub Issues 与常见问题。
- Certify: not sold, not used for unrelated purposes, not used for creditworthiness. / 勾选三项承诺。
