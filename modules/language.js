import { translations } from "/public/translations";
import { language } from "./geoLocation";
import { settingInitialBonusValue, twoStepFormData } from "./twoStepForm";
import { settingNodepBonus } from "./modalCurrency";
import { languageOptions } from "../public/data";

const headerLangBtn = document.querySelector(".header-lang-btn");
const headerLangList = document.querySelector(".header-lang-list");
const html = document.querySelector("html");

if (headerLangList) {
  headerLangList.innerHTML = Object.entries(languageOptions)
    .map(([langCode, { name, flag }]) => {
      return `
        <li>
          <a
            href="#"
            data-lang="${langCode}"
            class="language-link flex items-center gap-2 bg-[#ffffff] px-3 py-[9px] transition-all"
          >
            <img
              class="pointer-events-none shrink-0 overflow-hidden rounded-full"
              width="20"
              height="20"
              data-src="./img/flags/${flag}.svg"
              alt="${name} flag"
            />
            <span class="pointer-events-none">${name}</span>
          </a>
        </li>
      `;
    })
    .join("");
}

if (headerLangBtn) {
  // Флаги языков грузим только при первом открытии списка (~40 SVG, до нескольких МБ)
  let langFlagsLoaded = false;
  const loadLangFlags = () => {
    if (langFlagsLoaded) return;
    langFlagsLoaded = true;
    headerLangList.querySelectorAll("img[data-src]").forEach((img) => {
      img.src = img.dataset.src;
      img.removeAttribute("data-src");
    });
  };

  headerLangBtn.addEventListener("click", () => {
    loadLangFlags();
    headerLangList.classList.toggle("is-open");
  });

  // Клик мимо кнопки и списка — закрываем список (раньше он оставался
  // открытым, пока не нажмёшь на кнопку ещё раз).
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".header-lang-box")) {
      headerLangList.classList.remove("is-open");
    }
  });
}

function updateButtonText(lang) {
  const langBtnImg = headerLangBtn.querySelector("img");
  const headerLangName = document.querySelector(".header-lang-btn span");

  const { name, flag } = languageOptions[lang] || languageOptions.en;

  langBtnImg.setAttribute("src", `./img/flags/${flag}.svg`);
  headerLangName.innerHTML = name;
  html.setAttribute("lang", lang);
}

function updateContent(lang) {
  const elements = document.querySelectorAll("[data-translate]");
  elements.forEach((element) => {
    const key = element.getAttribute("data-translate");
    element.innerHTML = translations[lang][key];
  });
}

const RTL_LANGUAGES = ["ar"];

function changeLanguage(lang) {
  updateContent(lang);
  updateButtonText(lang);
  setActiveLanguageBtn(lang);

  if (RTL_LANGUAGES.includes(lang)) {
    html.setAttribute("dir", "rtl");
    document.body.classList.add("is-rtl");
  } else {
    html.setAttribute("dir", "ltr");
    document.body.classList.remove("is-rtl");
  }

  // Заглушки, которые рисуются из JS, а не через data-translate:
  // «страна не найдена» у телефона и у селекта страны. updateContent их не видит.
  window.dispatchEvent(new CustomEvent("lang:changed", { detail: lang }));
}

function setActiveLanguageBtn(currentLang) {
  document.querySelectorAll(".language-link").forEach((el) => {
    if (el.getAttribute("data-lang") === currentLang) {
      el.classList.add("active");
    } else {
      el.classList.remove("active");
    }
  });
}

function updateCurrentDomain() {
  document.querySelectorAll(".current-domain").forEach((domain) => {
    domain.innerHTML = window.location.hostname;
  });
}

async function initLanguage() {
  // язык уже выбран в geoLocation.js по ?lang= или браузеру
  changeLanguage(language);
  twoStepFormData.lang = localStorage.getItem("preferredLanguage");

  // Шаблон heroSubtitle приходит с пустыми суммами — заполняем сразу, иначе
  // игрок видит строку без цифр. Валюту уже выставил modalCurrency.js.
  try {
    settingInitialBonusValue(twoStepFormData.currency);
    settingNodepBonus(twoStepFormData.currency);
  } catch (error) {
    console.error("Error setting initial bonus value:", error);
  }

  setTimeout(() => {
    updateCurrentDomain();
    const currencyData = JSON.parse(localStorage.getItem("currencyData"));
    if (currencyData) {
      settingNodepBonus(currencyData.abbr);
    }
  }, 200);
}
initLanguage();

headerLangList.addEventListener("click", (e) => {
  e.preventDefault();
  const link = e.target.closest("a[data-lang]");
  if (!link) return;
  const targetLang = link.getAttribute("data-lang");
  changeLanguage(targetLang);
  // targetLang — уже код языка, а не страны: getSupportedLanguage() ждёт
  // countryCode и на "de"/"pl" возвращала "en", затирая выбор игрока
  localStorage.setItem("preferredLanguage", targetLang);

  const currencyData = JSON.parse(localStorage.getItem("currencyData"));
  settingInitialBonusValue(currencyData.abbr);
  settingNodepBonus(currencyData.abbr);
  twoStepFormData.lang = localStorage.getItem("preferredLanguage");
  updateCurrentDomain();
  headerLangList.classList.remove("is-open");
});
