// utils (проверка/формат номеров, ~260 КБ) не зашиваем в бандл — догружаются через loadUtils
import intlTelInput from "intl-tel-input";
import { geoData } from "./geoLocation";
import { Metadata } from "libphonenumber-js/core";
import minMetadata from "libphonenumber-js/metadata.min.json";
import { isValidPhoneNumber } from "libphonenumber-js";
import { otpCountriesReady } from "./phoneOtpCountries";
import { translations } from "/public/translations";

const translate = (lang, key) =>
  translations[lang]?.[key] ?? translations.en[key];

// язык: html lang (после language.js) или выбранный в geoLocation.js
const currentLang = () =>
  document.documentElement.getAttribute("lang") ||
  localStorage.getItem("preferredLanguage") ||
  "en";

const twoStepPhoneInput = document.querySelector(".two-step-phone-input");

const getPossibleLengths = (countryCode) => {
  try {
    const meta = new Metadata(minMetadata);
    meta.selectNumberingPlan(countryCode);
    return meta.numberingPlan.possibleLengths();
  } catch {
    return null;
  }
};

export const getMaxDigitsForCountry = (countryCode) => {
  const lengths = getPossibleLengths(countryCode);
  return lengths ? Math.max(...lengths) : 15;
};

// Национальный номер с нуля не начинается - это trunk prefix для набора внутри
// страны, в E.164 ему места нет.
export const stripTrunkPrefix = (digits) => digits.replace(/^0+/, "");

export const stripDuplicatedDialCode = (digits, countryCode, dialCode) => {
  if (!dialCode || !digits.startsWith(dialCode)) return digits;
  const rest = digits.slice(dialCode.length);
  const lengths = getPossibleLengths(countryCode);
  if (!rest || !lengths) return digits;
  const maxLen = Math.max(...lengths);
  if (digits.length > maxLen && rest.length <= maxLen) return rest;
  if (isValidPhoneNumber("+" + dialCode + digits)) return digits;
  if (isValidPhoneNumber("+" + digits)) return rest;
  if (lengths.includes(rest.length) && !lengths.includes(digits.length)) {
    return rest;
  }
  return digits;
};

const geoIpLookup = (success, failure) => {
  if (geoData && geoData.countryCode) {
    success(geoData.countryCode);
  } else {
    success("PL");
  }
};

const baseOptions = {
  loadUtils: () => import("intl-tel-input/utils"),
  initialCountry: "auto",
  separateDialCode: true,
  useFullscreenPopup: false,
  autoPlaceholder: "aggressive",
  geoIpLookup,
  customPlaceholder: function (selectedCountryPlaceholder) {
    return selectedCountryPlaceholder.replace(/[0-9]/g, "X");
  },
};

// Собственные строки библиотеки английские — отдаём переводы
const buildI18n = () => ({
  searchPlaceholder: translate(currentLang(), "searchPlaceholder"),
  zeroSearchResults: translate(currentLang(), "countryNotFound"),
});

// Страны с SMS-провайдером ГБ (phoneOtpCountries); null — без ограничения.
let onlyCountries = null;

// опции для нового инстанса: база, SMS-страны и актуальные переводы
const withI18n = (extra = {}) => ({
  ...baseOptions,
  ...(onlyCountries && { onlyCountries }),
  ...extra,
  i18n: buildI18n(),
});

// let, а не const: после списка SMS-стран инстанс пересоздаётся с onlyCountries,
// twoStepForm.js видит новый инстанс через живой импорт.
export let twoStepiti = intlTelInput(twoStepPhoneInput, withI18n());

// Инстанс здесь создаётся один раз и при смене языка не пересоздаётся, а
// опции i18n библиотека читает только при создании. Поэтому при смене языка
// переводим поиск стран прямо в DOM. «Ничего не найдено» библиотека кладёт
// только в скрытый .iti__a11y-text, а список молча пустеет — видимую заглушку
// рисует CSS (.iti__country-list:empty::after), текст отдаём ей переменной.
const syncItiI18n = () => {
  const lang = currentLang();
  const placeholder = translate(lang, "searchPlaceholder");
  document.querySelectorAll(".iti__search-input").forEach((el) => {
    el.setAttribute("placeholder", placeholder);
    el.setAttribute("aria-label", placeholder);
  });
  document.documentElement.style.setProperty(
    "--iti-zero-results",
    JSON.stringify(translate(lang, "countryNotFound")),
  );
};

syncItiI18n();
window.addEventListener("lang:changed", syncItiI18n);

// | ПОКАЗ ТЕЛЕФОНА (phoneOtpCountries)
// Блок телефона (шаг 4) скрыт в разметке, пока не пришёл список SMS-стран ГБ.
// Решение — по гео-стране (geoData), а не по стране адреса на шаге 4.
// Гео в списке — показываем с выпадашкой только из стран списка. Гео не в
// списке — оставляем скрытым: номер всё равно не сохранится, регистрация идёт
// с phone="" (twoStepForm.js исключает телефон из валидации шага 4).
// Списка нет (ошибка, таймаут 2 с) — показываем как раньше.
// Решение принимается один раз.
// Страховка: решения нет за 2,5 с после запуска модуля или оно упало —
// показываем как раньше, иначе пустой скрытый телефон навсегда держал бы
// кнопку отправки выключенной.
// Вторая страховка — инлайн-скрипт в <head>: если этот модуль не дошёл до
// решения за 3,5 с после DOMContentLoaded, он сам показывает блок и ставит
// __phoneFailsafeShown.
const DECIDE_TIMEOUT_MS = 2500;
let phoneState = "pending";

const setPhoneState = (state) => {
  if (phoneState === state) return;
  phoneState = state;
  window.__phoneDecided = true;
  if (state === "shown") {
    const phoneGroup = twoStepPhoneInput.closest(".two-step-group-phone");
    if (phoneGroup) phoneGroup.style.display = "";
  }
  window.dispatchEvent(
    new CustomEvent("phoneInput:decided", { detail: { state } }),
  );
};

const decidePhone = (state) => {
  if (phoneState === "pending") setPhoneState(state);
};

export const isPhoneInputHidden = () => phoneState === "hidden";

// destroy у iti не идемпотентен: повторный вызов удаляет родителя инпута,
// то есть всю группу телефона. Поэтому помним, стоит ли инстанс.
let itiAlive = true;

// Конструктор iti мог упасть, уже обернув инпут, — снимаем обёртку.
const unwrapIti = () => {
  const wrapper = twoStepPhoneInput.parentElement;
  if (!wrapper?.classList.contains("iti")) return;
  wrapper.parentNode.insertBefore(twoStepPhoneInput, wrapper);
  wrapper.remove();
};

const recreateIti = (initialCountry) => {
  if (itiAlive) twoStepiti.destroy();
  else unwrapIti();
  itiAlive = false;
  twoStepiti = intlTelInput(
    twoStepPhoneInput,
    withI18n({ initialCountry }),
  );
  itiAlive = true;
  syncItiI18n();
};

// Пересоздание, которое не бросает: упавший iti не должен ломать форму.
function safeRecreateIti(initialCountry) {
  try {
    recreateIti(initialCountry);
  } catch {}
}

setTimeout(() => decidePhone("shown"), DECIDE_TIMEOUT_MS);

otpCountriesReady.then((otpCountries) => {
  if (phoneState !== "pending") return;
  const geoCountry = (geoData?.countryCode || "PL").toLowerCase();
  // Страховка в <head> уже показала поле — оставляем как раньше, без ограничения.
  if (!otpCountries || window.__phoneFailsafeShown) return decidePhone("shown");
  if (!otpCountries.has(geoCountry)) return decidePhone("hidden");

  try {
    onlyCountries = [...otpCountries];
    recreateIti(geoCountry);
  } catch {
    onlyCountries = null;
    safeRecreateIti(geoCountry);
  }
  decidePhone("shown");
});

// Позиция сразу за n-й цифрой отформатированной строки (n=0 - самое начало).
// Нужна, чтобы вернуть курсор туда же, где он стоял до переформатирования.
export const caretAfterDigits = (text, n) => {
  if (n <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] >= "0" && text[i] <= "9" && ++seen === n) return i + 1;
  }
  return text.length;
};

export const formatByPlaceholder = (digits, placeholder) => {
  if (!placeholder) return digits;
  let out = "";
  let di = 0;
  for (const ch of placeholder) {
    if (di >= digits.length) break;
    if (ch === "X") {
      out += digits[di++];
    } else {
      out += ch;
    }
  }
  if (di < digits.length) out += digits.slice(di);
  return out;
};
