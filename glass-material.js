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
    let enabled = false;
    let filterValue = "";
    let lensSize = null;

    // 透镜/底座的滤镜参数都可以用 CSS 变量覆盖，便于当成库复用时统一调参。
    const readNum = (computed, name, fallback) => {
      const value = parseFloat(computed.getPropertyValue(name));
      return Number.isFinite(value) ? value : fallback;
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

    const buildLayer = (index, computed) => {
      const layer = layers[index];
      const size = measureLayer(index);
      if (!Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width < 1 || size.height < 1) return;
      // vendor 结构 + 参考图的观感；所有数值都可以被 CSS 变量覆盖。
      const strength = index === 1
        ? readNum(computed, '--glass-lens-strength', 26)
        : readNum(computed, '--glass-base-strength', layer.strength) * (size.height / 144);
      const depth = index === 1
        ? readNum(computed, '--glass-lens-depth', 6)
        : readNum(computed, '--glass-base-depth', layer.depth) * (size.height / 144);
      const cab = index === 1
        ? readNum(computed, '--glass-lens-cab', 2.2)
        : readNum(computed, '--glass-base-cab', layer.cab) * (size.height / 144);
      const blur = index === 1
        ? readNum(computed, '--glass-lens-blur', layer.blur)
        : readNum(computed, '--glass-base-blur', layer.blur);
      const brightness = index === 1
        ? readNum(computed, '--glass-lens-brightness', 1.1)
        : readNum(computed, '--glass-base-brightness', 1.03);
      const saturate = index === 1
        ? readNum(computed, '--glass-lens-saturate', 1.5)
        : readNum(computed, '--glass-base-saturate', 1.3);

      // 底座默认有 3px 高斯模糊且色散不足 0.5px，三通道色散完全被模糊淹没；
      // 当色散量被模糊淹没时自动走单通道位移，省掉 7 个全尺寸 GPU 滤镜 Pass；
      // 用户调高 --glass-base-cab 或降低 --glass-base-blur 时自动恢复三通道。
      const effectiveCab = index === 0 && blur >= 1.5 && cab <= blur * 0.35 ? 0 : cab;

      const key = [
        size.width.toFixed(1), size.height.toFixed(1), size.radius.toFixed(1),
        strength.toFixed(2), depth.toFixed(2), effectiveCab.toFixed(2),
        blur.toFixed(2), brightness.toFixed(2), saturate.toFixed(2),
      ].join("|");
      if (layer.key === key && layer.node && document.getElementById(layer.id)) {
        layer.element.style.setProperty(layer.variable, layer.effect);
        if (index === 1) filterValue = layer.effect;
        return;
      }
      layer.key = key;

      const filter = window.LiquidGlassFilter.createDisplacementFilterNode(document, {
        id: layer.id,
        ...size,
        depth,
        strength,
        chromaticAberration: effectiveCab,
      });
      const previous = document.getElementById(layer.id);
      if (previous) previous.replaceWith(filter);
      else defs.append(filter);
      layer.node = filter;

      // blur <= 0 时省略无意义的 blur(0px) 节点，避免额外滤镜图元。
      const chain = [];
      if (index === 1 && blur > 0.01) chain.push(`blur(${(blur / 2).toFixed(2)}px)`);
      chain.push(`url("#${layer.id}")`);
      if (blur > 0.01) chain.push(`blur(${blur.toFixed(2)}px)`);
      chain.push(`brightness(${brightness})`, `saturate(${saturate})`);
      layer.effect = chain.join(" ");
      layer.element.style.setProperty(layer.variable, layer.effect);
      if (index === 1) filterValue = layer.effect;
    };

    const apply = (onlyIndex = -1) => {
      enabled = supportsURL && !webkitOnly && (!reducedTransparency.matches || slider.hasAttribute("data-glass-allow-transparency"));
      slider.dataset.material = enabled ? "svg-refraction" : "frosted-fallback";
      if (!enabled) {
        layers.forEach((layer) => layer.element.style.removeProperty(layer.variable));
        filterValue = "";
        return;
      }
      const computed = getComputedStyle(slider);
      if (onlyIndex >= 0) {
        buildLayer(onlyIndex, computed);
      } else {
        buildLayer(0, computed);
        buildLayer(1, computed);
      }
    };

    const resize = (lensWidth, lensHeight) => {
      lensSize = Number.isFinite(lensWidth) && Number.isFinite(lensHeight) && lensWidth >= 1 && lensHeight >= 1
        ? { width: lensWidth, height: lensHeight, radius: lensHeight / 2 }
        : null;
      apply();
    };

    // 按需更新透镜贴图尺寸（只重建透镜层，不触碰底座层）。
    const resizeLens = (width, height) => {
      lensSize = { width, height, radius: height / 2 };
      apply(1);
    };

    const update = () => {};

    const destroy = () => {
      reducedTransparency.removeEventListener("change", onTransparencyChange);
      layers.forEach((layer) => {
        layer.node?.remove();
        layer.node = null;
        layer.element.style.removeProperty(layer.variable);
      });
    };

    const onTransparencyChange = () => apply();
    reducedTransparency.addEventListener("change", onTransparencyChange);
    return {
      resize,
      resizeLens,
      update,
      destroy,
      get filter() { return enabled ? filterValue : ""; },
    };
  };
})();
























