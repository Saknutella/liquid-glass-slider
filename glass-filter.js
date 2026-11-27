/*
 * 位移滤镜生成器（本项目的 SVG 折射底层）
 *
 * 说明：
 * - 本项目实现的是 slider/导航组件本身（布局、手势、弹簧、材质编排等）；
 * - 其中的“位移贴图 + 三通道色散”算法改编自开源项目 nikdelvin/liquid-glass（MIT）。
 * - 上游版权与许可全文见 THIRD_PARTY_NOTICES.md；分发时请保留该声明。
 *
 * API：window.LiquidGlassFilter.getDisplacementFilter({ width, height, radius, depth, strength, chromaticAberration })
 */
(() => {
  const getDisplacementMap = ({
    height,
    width,
    radius,
    depth,
  }) =>
    "data:image/svg+xml;utf8," +
    encodeURIComponent(`<svg height="${height}" width="${width}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
    <style>
        .mix { mix-blend-mode: screen; }
    </style>
    <defs>
        <linearGradient
          id="Y"
          x1="0"
          x2="0"
          y1="${Math.ceil((radius / height) * 15)}%"
          y2="${Math.floor(100 - (radius / height) * 15)}%">
            <stop offset="0%" stop-color="#0F0" />
            <stop offset="100%" stop-color="#000" />
        </linearGradient>
        <linearGradient
          id="X"
          x1="${Math.ceil((radius / width) * 15)}%"
          x2="${Math.floor(100 - (radius / width) * 15)}%"
          y1="0"
          y2="0">
            <stop offset="0%" stop-color="#F00" />
            <stop offset="100%" stop-color="#000" />
        </linearGradient>
    </defs>

    <rect x="0" y="0" height="${height}" width="${width}" fill="#808080" />
    <g filter="blur(2px)">
      <rect x="0" y="0" height="${height}" width="${width}" fill="#000080" />
      <rect
          x="0"
          y="0"
          height="${height}"
          width="${width}"
          fill="url(#Y)"
          class="mix"
      />
      <rect
          x="0"
          y="0"
          height="${height}"
          width="${width}"
          fill="url(#X)"
          class="mix"
      />
      <rect
          x="${depth}"
          y="${depth}"
          height="${height - 2 * depth}"
          width="${width - 2 * depth}"
          fill="#808080"
          rx="${radius}"
          ry="${radius}"
          filter="blur(${depth}px)"
      />
    </g>
</svg>`);

  // 位移贴图经过 2px + depth(6~9px) 高斯模糊，本身不含高频细节；
  // 以 0.5× 分辨率光栅化成 PNG 缓存供 feImage 采样，GPU 纹理像素减少 4× 且彻底消除
  // 每帧重复光栅化内嵌模糊 SVG 的开销（视觉与 1× SVG 几乎无差）。
  const RASTER_CACHE = new Map();
  const RASTER_CACHE_LIMIT = 48;
  let scratchA = null;
  let scratchB = null;

  const drawRoundedRect = (ctx, x, y, w, h, r) => {
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(x, y, w, h, r);
    } else {
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
  };

  /**
   * 同步把与 getDisplacementMap 等价的位移贴图光栅化成 PNG data URL。
   * 只在挂载或尺寸/参数变更时执行一次，渲染期间零 CPU、零内嵌 SVG 模糊重绘。
   */
  const getRasterDisplacementMap = ({
    height,
    width,
    radius,
    depth,
    scale = 0.5,
  }) => {
    if (typeof document === "undefined") {
      return getDisplacementMap({ height, width, radius, depth });
    }
    const cw = Math.max(4, Math.round(width * scale));
    const ch = Math.max(4, Math.round(height * scale));
    const sx = cw / width;
    const sy = ch / height;
    const s = Math.min(sx, sy);
    const key = `${cw}|${ch}|${(radius * s).toFixed(1)}|${(depth * s).toFixed(1)}`;
    const hit = RASTER_CACHE.get(key);
    if (hit) return hit;

    if (!scratchA) {
      scratchA = document.createElement("canvas");
      scratchB = document.createElement("canvas");
    }
    scratchA.width = scratchB.width = cw;
    scratchA.height = scratchB.height = ch;
    const gctx = scratchA.getContext("2d");
    const octx = scratchB.getContext("2d");
    if (!gctx || !octx || !("filter" in gctx)) {
      return getDisplacementMap({ height, width, radius, depth });
    }

    const y1 = ch * (Math.ceil((radius / height) * 15) / 100);
    const y2 = ch * (Math.floor(100 - (radius / height) * 15) / 100);
    const x1 = cw * (Math.ceil((radius / width) * 15) / 100);
    const x2 = cw * (Math.floor(100 - (radius / width) * 15) / 100);

    // 1. 复现 <g> 内容：底色 #000080 + screen 混合 Y(绿)/X(红) 渐变 + 模糊内圆角矩形
    gctx.globalCompositeOperation = "source-over";
    gctx.filter = "none";
    gctx.fillStyle = "#000080";
    gctx.fillRect(0, 0, cw, ch);

    gctx.globalCompositeOperation = "screen";
    const gradY = gctx.createLinearGradient(0, y1, 0, y2);
    gradY.addColorStop(0, "#00ff00");
    gradY.addColorStop(1, "#000000");
    gctx.fillStyle = gradY;
    gctx.fillRect(0, 0, cw, ch);

    const gradX = gctx.createLinearGradient(x1, 0, x2, 0);
    gradX.addColorStop(0, "#ff0000");
    gradX.addColorStop(1, "#000000");
    gctx.fillStyle = gradX;
    gctx.fillRect(0, 0, cw, ch);

    gctx.globalCompositeOperation = "source-over";
    const sdX = Math.max(0, depth * sx);
    const sdY = Math.max(0, depth * sy);
    const iw = Math.max(0, cw - 2 * sdX);
    const ih = Math.max(0, ch - 2 * sdY);
    if (iw > 0 && ih > 0) {
      const sr = Math.max(0, Math.min(radius * s, iw / 2, ih / 2));
      const blurPx = Math.max(0, depth * s);
      gctx.filter = blurPx > 0.05 ? `blur(${blurPx.toFixed(2)}px)` : "none";
      gctx.fillStyle = "#808080";
      drawRoundedRect(gctx, sdX, sdY, iw, ih, sr);
      gctx.fill();
      gctx.filter = "none";
    }

    // 2. 复现外层 #808080 底 + blur(2px) 合成
    octx.filter = "none";
    octx.fillStyle = "#808080";
    octx.fillRect(0, 0, cw, ch);
    octx.filter = `blur(${(2 * s).toFixed(2)}px)`;
    octx.drawImage(scratchA, 0, 0);
    octx.filter = "none";

    const url = scratchB.toDataURL("image/png");
    if (RASTER_CACHE.size >= RASTER_CACHE_LIMIT) {
      RASTER_CACHE.delete(RASTER_CACHE.keys().next().value);
    }
    RASTER_CACHE.set(key, url);
    return url;
  };

  /**
   * 生成一段内联 SVG 滤镜（data URL + fragment id）。
   * 三通道位移量：R = strength + 2×cab，G = strength + 1×cab，B = strength。
   * 当 chromaticAberration 接近 0 时自动退化为单通道位移，省掉 2× 位移 + 3× 矩阵 + 2× 混合。
   */
  const getDisplacementFilter = ({
    height,
    width,
    radius,
    depth,
    strength = 100,
    chromaticAberration = 0,
    mapHref,
  }) => {
    const href = mapHref || getRasterDisplacementMap({ height, width, radius, depth });
    const singleChannel = Math.abs(chromaticAberration) < 0.05;
    const body = singleChannel
      ? `<feDisplacementMap
                in="SourceGraphic"
                in2="displacementMap"
                scale="${strength}"
                xChannelSelector="R"
                yChannelSelector="G"
            />`
      : `<feDisplacementMap
                transform-origin="center"
                in="SourceGraphic"
                in2="displacementMap"
                scale="${strength + chromaticAberration * 2}"
                xChannelSelector="R"
                yChannelSelector="G"
            />
            <feColorMatrix
            type="matrix"
            values="1 0 0 0 0
                    0 0 0 0 0
                    0 0 0 0 0
                    0 0 0 1 0"
            result="displacedR"
                    />
            <feDisplacementMap
                in="SourceGraphic"
                in2="displacementMap"
                scale="${strength + chromaticAberration}"
                xChannelSelector="R"
                yChannelSelector="G"
            />
            <feColorMatrix
            type="matrix"
            values="0 0 0 0 0
                    0 1 0 0 0
                    0 0 0 0 0
                    0 0 0 1 0"
            result="displacedG"
                    />
            <feDisplacementMap
                    in="SourceGraphic"
                    in2="displacementMap"
                    scale="${strength}"
                    xChannelSelector="R"
                    yChannelSelector="G"
                />
                <feColorMatrix
                type="matrix"
                values="0 0 0 0 0
                        0 0 0 0 0
                        0 0 1 0 0
                        0 0 0 1 0"
                result="displacedB"
                        />
              <feBlend in="displacedR" in2="displacedG" mode="screen"/>
              <feBlend in2="displacedB" mode="screen"/>`;

    return (
      "data:image/svg+xml;utf8," +
      encodeURIComponent(`<svg height="${height}" width="${width}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
    <defs>
        <filter id="displace" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
            <feImage x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none" href="${href}" result="displacementMap" />
            ${body}
        </filter>
    </defs>
</svg>`) +
      "#displace"
    );
  };

  /**
   * 直接构造 SVG <filter> DOM 节点（免去 encodeURIComponent + DOMParser 开销）。
   * 过滤区域紧贴 0..100%（所有位移向量均向内采样，无需默认 -10%..120% 扩边，减少 31% 像素填充）。
   * 注意：feImage 处于默认 primitiveUnits="userSpaceOnUse"，宽高必须用元素像素尺寸，不能写 100%
   * （宿主 <svg> 尺寸为 0×0，百分比会解析成 0）。
   */
  const createDisplacementFilterNode = (doc, {
    id,
    height,
    width,
    radius,
    depth,
    strength = 100,
    chromaticAberration = 0,
    mapScale = 0.5,
  }) => {
    const ns = "http://www.w3.org/2000/svg";
    const el = (tag, attrs) => {
      const node = doc.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
      return node;
    };
    const href = getRasterDisplacementMap({ height, width, radius, depth, scale: mapScale });
    const filter = el("filter", {
      id,
      x: "0",
      y: "0",
      width: "100%",
      height: "100%",
      "color-interpolation-filters": "sRGB",
    });
    filter.append(el("feImage", {
      x: "0",
      y: "0",
      width,
      height,
      preserveAspectRatio: "none",
      href,
      result: "displacementMap",
    }));

    if (Math.abs(chromaticAberration) < 0.05) {
      filter.append(el("feDisplacementMap", {
        in: "SourceGraphic",
        in2: "displacementMap",
        scale: strength,
        xChannelSelector: "R",
        yChannelSelector: "G",
      }));
      return filter;
    }

    const channels = [
      { scale: strength + chromaticAberration * 2, matrix: "1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0", result: "displacedR" },
      { scale: strength + chromaticAberration, matrix: "0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0", result: "displacedG" },
      { scale: strength, matrix: "0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0", result: "displacedB" },
    ];
    for (const ch of channels) {
      filter.append(el("feDisplacementMap", {
        in: "SourceGraphic",
        in2: "displacementMap",
        scale: ch.scale,
        xChannelSelector: "R",
        yChannelSelector: "G",
      }));
      filter.append(el("feColorMatrix", {
        type: "matrix",
        values: ch.matrix,
        result: ch.result,
      }));
    }
    filter.append(el("feBlend", { in: "displacedR", in2: "displacedG", mode: "screen" }));
    filter.append(el("feBlend", { in2: "displacedB", mode: "screen" }));
    return filter;
  };

  window.LiquidGlassFilter = Object.freeze({
    getDisplacementMap,
    getRasterDisplacementMap,
    getDisplacementFilter,
    createDisplacementFilterNode,
  });
})();
