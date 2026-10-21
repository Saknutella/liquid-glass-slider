# 第三方许可

完整许可见 `LICENSE.txt` 与仓库根目录 `THIRD_PARTY_NOTICES.md`。

# Third-party notices / 第三方许可

本项目实现的是 slider / 底部导航组件（布局、手势、弹簧、材质编排、API 等）。
其中**部分位移贴图与三通道色散算法改编自** [nikdelvin/liquid-glass](https://github.com/nikdelvin/liquid-glass)，
该算法以 MIT 许可发布；本项目没有直接搬运对方的组件目录，而是把所需部分整合进了 [`glass-filter.js`](./glass-filter.js)。

分发本项目（包括 `dist/` 产物与单文件版）时，请保留下面的版权与许可声明。

- Project: [nikdelvin/liquid-glass](https://github.com/nikdelvin/liquid-glass)
- Revision: `49251869805a117db87c70998e3f7b83719c690e`
- License: MIT, copyright (c) 2025 Nikita Stadnik
- Adapted concept: displacement map + RGB three-channel displacement filter

```
MIT License

Copyright (c) 2025 Nikita Stadnik

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 备注

- 本项目自己的代码（`liquid-glass.js`、`glass-filter.js`、`glass-material.js`、CSS、示例页等）以 MIT 发布，见根目录 `LICENSE`。
- 图标为手写 SVG 路径，演示背景为 CSS 渐变，未包含第三方图片或字体。
- “Liquid Glass”“iOS” 仅用于描述视觉风格，本项目与 Apple 无任何关联，也未使用 Apple 的商标、图标或字体素材。

