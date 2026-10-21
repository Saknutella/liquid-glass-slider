// 展示页逻辑；接入业务时不需要此文件。
const component = document.querySelector(".glass-slider");
const status = document.querySelector("#selection-status");
const names = { 0: "首页", 1: "数码", 3: "发现", 4: "我的" };

component.addEventListener("change", (event) => {
  if (event.target.matches(".glass-slider__input")) {
    status.textContent = `当前：${names[event.target.value]}`;
  }
});

document.querySelectorAll("[data-preview-theme]").forEach((button) => {
  button.addEventListener("click", () => {
    const theme = button.dataset.previewTheme;
    document.body.dataset.theme = theme;
    component.dataset.theme = theme;
    document.querySelectorAll("[data-preview-theme]").forEach((item) => {
      item.setAttribute("aria-pressed", String(item === button));
    });
  });
});

let toastTimer;
component.querySelector(".glass-slider__action").addEventListener("click", () => {
  const toast = document.querySelector(".toast");
  toast.textContent = "这里接入你的发布操作";
  toast.setAttribute("data-visible", "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.removeAttribute("data-visible"), 2200);
});
