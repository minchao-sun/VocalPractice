# VocalPractice

浏览器里的声乐练习页，复刻 PitchTraining 桌面版中的「声乐练习」模式（八度琶音 /
短琶音），并加入基础音阶与自由练习。无需安装 Python 或桌面程序，打开网页即可使用。

**在线地址：<https://minchao-sun.github.io/VocalPractice/>**

## 功能

- **八度琶音**：`1-3-5-8-5-3-1`，以及短琶音 `1-3-5-3-1`。
- **基础音阶**：上行 `1-2-3-4-5` / 下行 `5-4-3-2-1`，用「方向」开关切换；
  序列最后一个音使用 1 秒采样，并高亮 1 秒。
- **自由练习**：选择「练习模式 → 自由练习」后，点击任意琴键立即播放该音
  （1 秒钢琴采样）；大字显示当前音名与频率，没有起始音或音序限制。
- **最高音重复**：八度琶音可选 1 次或 4 次（例如 4 次得到
  `1-3-5-8-8-8-8-5-3-1`）。
- **起始音移调**：点击虚拟键盘 C2–C6 的任意琴键即可移调，并立即播放。
- **和弦 + 音阶/琶音**：先同时奏响 1-3-5 主和弦（1 秒），留 0.2 秒间隙，再按
  300 ms 的间隔弹奏琶音或音阶；钢琴采样之间自然重叠。基础音阶使用主和弦作为
  音高参考。
- **逐音练习**：「下一音」前进到下一个音；最后一个音之后再次点击会从头开始并
  重新播放整条序列。「重新开始」回到第一个音。
- **同步高亮**：播放时琴键实时亮起；练习模式下当前音、起始音在键盘上有标记；
  自由练习会标出最近弹奏的琴键。
- **浅色响应式界面**：桌面、平板和手机均可使用；手机端键盘可左右滑动。
- **偏好记忆**：练习模式、起始音、最高音重复次数、音阶方向保存在
  `localStorage`。默认是八度琶音、C3 起始、最高音重复 4 次（与桌面版当前保存的
  偏好一致）；基础音阶默认上行；自由练习也会作为最后使用的模式被记住。
- **键盘操作**：Tab 进入琴键后，可用左右方向键逐个琴键移动，Home/End 跳到两端。

声乐练习模式本身不使用麦克风（桌面版在这个模式下也会隐藏麦克风控件），因此网页
不需要申请麦克风权限。桌面版的唱准训练、听音选择、麦克风评分等其他模式不在本仓库
范围内。

## 本地运行

这是一个纯静态站点，没有构建步骤：

```bash
cd VocalPractice
python3 -m http.server 8000
```

然后打开 <http://localhost:8000/>。直接双击 `index.html` 无法加载模块和采样，
需要通过 HTTP 访问。

> 浏览器要求先有一次用户点击才能播放音频；页面已处理这个限制。钢琴音色会在页面
> 打开后于后台加载，第一次播放时会等待加载/解码完成。

## 测试

```bash
node --test tests/
```

`tests/browser-selftest.html` 会在浏览器里实际解码钢琴采样并检查音频调度。启动本地
服务器后访问 <http://localhost:8000/tests/browser-selftest.html>，页面会显示
`PASS` 或失败详情。

## 目录结构

```
index.html                  页面结构
assets/styles.css           浅色主题与响应式布局
assets/js/music.js          音名、频率等基础工具
assets/js/exercises.js      练习定义、音序生成、起始音范围
assets/js/audio.js          钢琴采样加载、解码与调度
assets/js/app.js            页面状态、交互与播放逻辑
vendor/piano-notes/         精简后的钢琴采样（C2–C7）
tools/build_samples.py      从上游 JSON 生成精简采样
tests/                      Node 单元测试与浏览器自检页
```

## 钢琴采样

网页使用与桌面版相同的 **wilson428/Piano-Notes** MP3 采样（源自 University of
Iowa MIS Steinway B，MIT 许可）。原始 `audio_500.json` 和 `audio_1000.json`
各自包含 88 个琴键，约为 1 MB 和 1.9 MB。

网页只需要 C2–C7，因此 `tools/build_samples.py` 只保留 61 个琴键，并原样保留 MP3
字节，不重新编码：

- `audio_500.json`：约 690 KiB，用于琶音；
- `audio_1000.json`：约 1.3 MiB，用于开头的和弦。

两个文件合计约 2 MB，浏览器在页面打开后加载并缓存。需要重新生成时：

```bash
python3 tools/build_samples.py --source ../PitchTraining/web/vendor/piano-notes
```

采样许可见 [vendor/piano-notes/LICENSE.md](vendor/piano-notes/LICENSE.md)，
来源说明见 [vendor/piano-notes/SOURCE.md](vendor/piano-notes/SOURCE.md)。

## 部署

仓库通过 GitHub Pages 直接从 `main` 分支根目录发布，`.nojekyll` 关闭 Jekyll
处理。以后更新只需要提交并推送到本仓库，个人主页仓库不需要跟着更新（主页只保留
一个入口链接）。

## 添加新的练习

在 `assets/js/exercises.js` 的 `EXERCISES` 中追加一项即可，UI、移调、音序和播放
会自动适配：

```js
{
  id: "major_pentatonic",
  name: "大调五声音阶",
  description: "从起始音开始的上行五声音阶。",
  intervals: [0, 2, 4, 7, 9, 12],
  chordNoteCount: 3,
  topNoteRepeatOptions: [1],
}
```

`intervals` 必须以 `0` 开头，表示用户选择的起始音。可选字段
`directionIntervals` / `finalNoteDurationMs` 用于基础音阶这类双向练习（最后一个音
使用更长的采样）；`chordIntervals` 可以显式指定开头和弦。

## 兼容性

需要支持 ES modules 和 Web Audio API 的现代浏览器：Chrome / Edge / Firefox /
Safari（含 iOS Safari 15+）。音频通过 Web Audio 调度，不依赖 Flash 或插件。

## 许可

页面代码使用 MIT 许可，见 [LICENSE](LICENSE)。钢琴采样使用上游的 MIT 许可。
