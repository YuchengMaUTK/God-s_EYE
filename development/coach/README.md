# 智能陪练

这是独立的三阶练习入口，日常练习的入口和构建流程保持原样。所有命令从 `development` 执行。使用 Node.js 22.12 或更新版本。

```sh
npm ci
npm run build:coach
```

用最新版桌面 Chrome 或 Edge 双击打开 `dist/GodsEye-Coach.html`。构建器按清单校验识别资源，优先使用本机已有的 `assets/private`，缺少时从仓库根目录的 GodsEYE.html 读取。加上 `-- --no-demo --from-page` 可强制构建无示例录像的 `dist/GodsEye-Coach-standalone.html`。无需单独安装推理库。

## 摄像头建模

1. 选择「扫描魔方」中的「自动扫描」，允许打开摄像头。使用标准配色三阶，白顶绿前时红色在右。起手朝向不限，也无需输入打乱。
2. 先让两个相邻面的中心入镜。保持各层对齐，缓慢转动整颗魔方，中途上仰、下俯，展示六面。灰格表示还需要清楚地展示。只水平转一圈可能看不见顶、底。
3. 六面通过检查后，页面自动进入练习。遇到反光、遮挡或误转一层，可以按提示补拍、重扫或手动核对。点「关闭相机」会释放摄像头，保留已建立的状态。

相机只在当前设备处理。采集器按视频帧时间戳取样，最多保留一个待处理的图像。单线程 WebAssembly 在独立 Worker 内复用主项目的取景跟踪、A 模型、格心解码和几何拟合。以六个中心的颜色、帧间朝向和重叠贴纸确定位置，按同一贴纸累积多次观测。在本次扫描内估计六色参考和红橙差异。每格必须有观测，再检查角块、棱块、扭转、翻转和排列奇偶性。合法状态仍可能和实物不同，遇到彩光、镜像视频或非标准配色时请人工核对。练习记录只保存在此浏览器，不保存相机图像。

## 本机验证

```sh
node --test coach/test/scan.test.mjs
node coach/test/scans.mjs
node coach/test/camera-flow.mjs
npm run build:coach -- --no-demo --from-page
node coach/test/camera-flow.mjs --standalone --mobile
```

浏览器测试使用页面真实识别程序，把合成图或指定录像放进虚拟摄像头，不访问物理摄像头。合成测试包含不同打乱、复原态、遮挡、光照变化和看不到两极的水平展示。用 `node coach/test/capture-real.mjs <开拧前录像.mp4> <参考.json>` 可测试自己的录像。脚本在建模结束后才读取参考中的 scramble 比对。请勿提交私人视频、实拍帧、测试缓存及构建产物。
