// Заголовки шагов: длинное слово («ЗАРЕГИСТРИРУЙТЕСЬ», «REKISTERÖIDY») не рвём, а уменьшаем кегль,
// пока слово не влезет в колонку. Кегль общий для всех шагов — по самому длинному заголовку.
// Базовый кегль берётся из CSS. Fail-open: при ошибке остаётся CSS.
const MIN_FONT_SIZE = 12;

const overflows = (title) => title.scrollWidth > title.clientWidth + 1;

function measureFit(title) {
  if (!title.clientWidth) return null;
  let size = parseFloat(getComputedStyle(title).fontSize);
  while (overflows(title) && size > MIN_FONT_SIZE) {
    size -= 0.5;
    title.style.fontSize = `${size}px`;
  }
  return size;
}

function fitTitles(titles) {
  titles.forEach((title) => {
    title.style.fontSize = "";
    title.classList.remove("is-overflow");
  });
  const base = parseFloat(getComputedStyle(titles[0]).fontSize);
  const sizes = titles.map(measureFit).filter((size) => size !== null);
  titles.forEach((title) => {
    title.style.fontSize = "";
  });
  if (!sizes.length) return;
  const size = Math.min(...sizes);
  if (size < base) {
    titles.forEach((title) => {
      title.style.fontSize = `${size}px`;
    });
  }
  titles.forEach((title) => {
    if (overflows(title)) title.classList.add("is-overflow");
  });
}

function updateSwiper() {
  try {
    document.querySelector(".step-slider")?.swiper?.update();
  } catch (e) {}
}

function initStepTitleFit() {
  const titles = Array.from(document.querySelectorAll(".ny-step-title"));
  if (!titles.length) return;

  let frame = 0;
  const fitAll = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      try {
        fitTitles(titles);
      } catch (e) {}
      updateSwiper();
    });
  };

  fitAll();

  if ("MutationObserver" in window) {
    const mutationObserver = new MutationObserver(fitAll);
    titles.forEach((title) =>
      mutationObserver.observe(title, { childList: true, characterData: true, subtree: true }),
    );
  }

  if ("ResizeObserver" in window) {
    const widths = new Map();
    const resizeObserver = new ResizeObserver((entries) => {
      let changed = false;
      entries.forEach((entry) => {
        const width = Math.round(entry.contentRect.width);
        if (widths.get(entry.target) !== width) {
          widths.set(entry.target, width);
          changed = true;
        }
      });
      if (changed) fitAll();
    });
    titles.forEach((title) => resizeObserver.observe(title));
  }

  if (document.fonts) {
    document.fonts.ready.then(fitAll).catch(() => {});
    document.fonts.addEventListener?.("loadingdone", fitAll);
  }
}

try {
  initStepTitleFit();
} catch (e) {}
