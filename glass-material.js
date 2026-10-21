/*
 * 把 glass-filter.js 生成的 SVG 位移滤镜接入普通 DOM。
 * 位移贴图/三通道色散算法改编自 nikdelvin/liquid-glass（MIT），许可见 THIRD_PARTY_NOTICES.md。
 * 每个实例用独立 id；静止时复用贴图，透镜尺寸变化时按新尺寸重建。
 *
 * 强度约定（参考 iOS 26 观感实测值折算）：
 * - 底座：弱折射，只让边缘轻微弯折背景；
 * - 透镜：静息 8，按下 +10，速度最多 +6；色散随位移同步增大（≈2px 量级）。
 */
(() => {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.style.cssText = "position:absolute;pointer-events:none;overflow:hidden";
  const defs = document.createElementNS(ns, "defs");
  svg.append(defs);
  document.body.append(svg);
  let serial = 0;

  const supportsURL = CSS.supports("backdrop-filter", 'url("#test")');
  // WebKit 部分版本接受语法但不渲染 URL 背景滤镜，保留上游 Safari 降级。
  const webkitOnly = /AppleWebKit/.test(navigator.userAgent) &&
    !/Chrome\/|Chromium\/|Edg\//.test(navigator.userAgent);
  const reducedTransparency = matchMedia("(prefers-reduced-transparency: reduce)");

  window.createLiquidGlassMaterial = (slider, thumb) => {
    const id = ++serial;
    const layers = [
      { element: slider, variable: "--glass-refraction", id: `lg-base-${id}`,
        strength: 18, depth: 9, cab: .5, blur: 3,
        node: null, effect: "", key: "" },
      { element: thumb, variable: "--thumb-refraction", id: `lg-thumb-${id}`,
        strength: 34, depth: 8, cab: 1.5, blur: 0,
        node: null, effect: "", key: "" },
    ];
    let movingLayer = null;
    let lastStrength = -1;
    let enabled = false;
    let refractionScale = 1;
    let filterValue = "";
    let lensSize = null;

    let lensScale = 1;
    // 透镜/底座的滤镜参数都可以用 CSS 变量覆盖，便于当成库复用时统一调参。
    const readNum = (name, fallback) => {
      const value = parseFloat(getComputedStyle(slider).getPropertyValue(name));
      return Number.isFinite(value) ? value : fallback;
    };
    const applyStrength = (strength, cabPx) => {
      if (!movingLayer || !Number.isFinite(strength)) return;
      if (Math.abs(lastStrength - strength) < .2) return;
      lastStrength = strength;
      // 沿用 vendor 的三通道结构：R/G/B 的 scale 依次错开 2×cab、1×cab、0，越靠边色散越明显。
      const offset = Number.isFinite(cabPx) ? cabPx : 0;
      movingLayer.forEach((node, index) => {
        const amount = strength + (2 - index) * offset;
        if (Number.isFinite(amount)) node.setAttribute("scale", amount.toFixed(2));
      });
    };

    const measureLayer = (index) => {
      if (index === 1 && lensSize) return lensSize;
      const layer = layers[index];
      const width = layer.element.offsetWidth;
      const height = layer.element.offsetHeight;
      const radius = Math.min(
        width / 2,
        height / 2,
        parseFloat(getComputedStyle(layer.element).borderTopLeftRadius) || height / 2
      );
      return { width, height, radius };
    };

    const apply = () => {
      enabled = supportsURL && !webkitOnly && (!reducedTransparency.matches || slider.hasAttribute("data-glass-allow-transparency"));
      slider.dataset.material = enabled ? "svg-refraction" : "frosted-fallback";
      if (!enabled) {
        layers.forEach((layer) => layer.element.style.removeProperty(layer.variable));
        movingLayer = null;
        filterValue = "";
        return;
      }
      layers.forEach((layer, index) => {
        const size = measureLayer(index);
        if (!Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width < 1 || size.height < 1) return;
        // vendor 结构 + 参考图的观感；所有数值都可以被 CSS 变量覆盖。
        const strength = index === 1
          ? readNum('--glass-lens-strength', 26)
          : readNum('--glass-base-strength', layer.strength) * (size.height / 144);
        const depth = index === 1
          ? readNum('--glass-lens-depth', 6)
          : readNum('--glass-base-depth', layer.depth) * (size.height / 144);
        const cab = index === 1
          ? readNum('--glass-lens-cab', 2.2)
          : readNum('--glass-base-cab', layer.cab) * (size.height / 144);
        const blur = index === 1 ? readNum('--glass-lens-blur', layer.blur) : layer.blur;
        const brightness = index === 1
          ? readNum('--glass-lens-brightness', 1.1)
          : readNum('--glass-base-brightness', 1.03);
        const saturate = index === 1
          ? readNum('--glass-lens-saturate', 1.5)
          : readNum('--glass-base-saturate', 1.3);
        const key = [size.width.toFixed(1), size.height.toFixed(1), size.radius.toFixed(1),
          strength.toFixed(2), depth.toFixed(2), cab.toFixed(2),
          blur.toFixed(2), brightness.toFixed(2), saturate.toFixed(2)].join("|");
        if (layer.key === key && layer.node && document.getElementById(layer.id)) {
          layer.element.style.setProperty(layer.variable, layer.effect);
          return;
        }
        layer.key = key;
        if (index === 1) refractionScale = Math.min(1, size.height / 124);

        const url = window.LiquidGlassFilter.getDisplacementFilter({
          ...size,
          depth,
          strength,
          chromaticAberration: cab,
        });
        // 解包库生成的 data URL：保留其节点，便于逐帧调整三通道强度。
        const source = decodeURIComponent(url.slice(url.indexOf(",") + 1, url.lastIndexOf("#")));
        const documentSVG = new DOMParser().parseFromString(source, "image/svg+xml");
        const filter = document.importNode(documentSVG.querySelector("filter"), true);
        filter.id = layer.id;
        const previous = document.getElementById(layer.id);
        if (previous) previous.replaceWith(filter);
        else defs.append(filter);
        layer.node = filter;
        layer.effect = index === 1
          ? `blur(${blur / 2}px) url("#${layer.id}") blur(${blur}px) brightness(${brightness}) saturate(${saturate})`
          : `url("#${layer.id}") blur(${blur}px) brightness(${brightness}) saturate(${saturate})`;
        layer.element.style.setProperty(layer.variable, layer.effect);
        if (index === 1) {
          movingLayer = [...filter.querySelectorAll("feDisplacementMap")];
          filterValue = layer.effect;
        }
      });
      lastStrength = -1;
      // 完全沿用 vendor 生成的位移与三通道色散，不再逐帧改写 scale。
    };

    const resize = () => {
      lensSize = null;
      apply();
    };

    // 拖动放大时调用：按当前 layout 尺寸重建透镜贴图，保持真实的边缘折射。
    const resizeLens = (width, height) => {
      lensSize = { width, height, radius: height / 2 };
      apply();
    };

    const update = () => {};

    reducedTransparency.addEventListener("change", resize);
    return {
      resize,
      resizeLens,
      update,
      get filter() { return enabled ? filterValue : ""; },
    };
  };
})();
























