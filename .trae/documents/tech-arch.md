## 1. 架构设计

```mermaid
graph TD
    subgraph "浏览器端 (纯原生)"
        A["index.html<br/>页面结构"] --> B["CSS 样式<br/>视觉呈现"]
        A --> C["app.js<br/>核心逻辑"]
        C --> D["Web Audio API<br/>音频采集与分析"]
        D --> E["AnalyserNode<br/>FFT 频域分析"]
        C --> F["Canvas API<br/>频谱绘制"]
        C --> G["UI 交互控制<br/>按钮/鼠标事件"]
    end
```

## 2. 技术说明

- **前端**：纯原生 HTML5 + CSS3 + JavaScript (ES6+)，无任何第三方库
- **音频处理**：Web Audio API (AudioContext, MediaStreamAudioSourceNode, AnalyserNode)
- **可视化**：Canvas 2D API
- **部署**：静态文件，直接用浏览器打开 index.html 即可运行，无需任何服务器

### 核心技术要点
1. **音频采集**：使用 `navigator.mediaDevices.getUserMedia({ audio: true })` 获取麦克风权限
2. **FFT 分析**：`AnalyserNode.fftSize = 2048`，获取 1024 个频域数据点
3. **频域数据**：`AnalyserNode.getByteFrequencyData()` 获取 0-255 范围的振幅值
4. **频率计算**：每个频率点的带宽 = 采样率 / FFT大小，通常为 48000/2048 ≈ 23.4 Hz

## 3. 文件结构

```
/
├── index.html          # 主页面，包含 Canvas 和控制按钮
├── app.js              # 所有 JavaScript 逻辑
└── .trae/
    └── documents/
        ├── prd.md      # 产品需求文档
        └── tech-arch.md # 技术架构文档
```

## 4. 核心数据结构

### 状态管理（app.js 内）
```javascript
const state = {
  isRunning: false,           // 是否正在采集
  isPaused: false,            // 是否暂停
  frequencyScale: 'linear',   // 'linear' | 'log'
  peakHold: false,            // 峰值保持开关
  peakHoldData: [],           // 峰值保持数据数组
  lastFrequencyData: [],      // 最后一帧频域数据（用于暂停后查询）
  audioContext: null,
  analyser: null,
  dataArray: null,            // Uint8Array 频域数据缓冲区
  sampleRate: 48000,
  fftSize: 2048,
  hoverFreq: null,            // 鼠标悬停的频率
  hoverAmp: null              // 鼠标悬停的振幅
};
```

## 5. 核心算法

### 5.1 线性频率轴映射
```
x = (i / binCount) * canvasWidth
frequency = i * (sampleRate / fftSize)
```

### 5.2 对数频率轴映射
```
minFreq = 20 Hz
maxFreq = sampleRate / 2 = 24000 Hz
logMin = log10(minFreq)
logMax = log10(maxFreq)
frequency = 10^(logMin + (x / canvasWidth) * (logMax - logMin))
i = frequency / (sampleRate / fftSize)
```

### 5.3 基频估算
```
遍历 dataArray 找到最大值的索引 maxIndex
fundamentalFreq = maxIndex * (sampleRate / fftSize)
```

### 5.4 峰值保持更新
```
对每个频率点 i:
  if currentAmplitude > peakHoldData[i]:
    peakHoldData[i] = currentAmplitude
  else:
    peakHoldData[i] *= 0.98  // 缓慢衰减
```

### 5.5 鼠标悬停频率查询（暂停时）
```
根据鼠标 x 坐标和当前频率轴类型，反算对应的频率
从 lastFrequencyData 中插值获取该频率的振幅值
```

## 6. 性能优化

1. **requestAnimationFrame**：使用 RAF 进行绘制，与显示器刷新率同步
2. **TypedArray**：使用 Uint8Array 存储频域数据，内存效率高
3. **Canvas 双缓冲**：可考虑离屏 Canvas 避免闪烁（本项目简单可省略）
4. **避免频繁重排**：DOM 操作集中处理，CSS 使用 transform 而非 top/left

## 7. 浏览器兼容性

- 支持所有现代浏览器（Chrome, Firefox, Safari, Edge）
- `getUserMedia` 需要 HTTPS 或 localhost 环境
- 直接打开本地 file:// 协议在部分浏览器可能受限，建议使用本地静态服务器
