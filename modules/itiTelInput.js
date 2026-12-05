import intlTelInput from "intl-tel-input";
import { Metadata } from "libphonenumber-js/core";
import minMetadata from "libphonenumber-js/metadata.min.json";
import { otpCountriesReady } from "./phoneOtpCountries";
import { geoData } from "./geoLocation";

const getMaxDigitsForCountry = (countryCode) => {
  try {
    const meta = new Metadata(minMetadata);
    meta.selectNumberingPlan(countryCode);
    return Math.max(...meta.numberingPlan.possibleLengths());
  } catch {
    return 15;
  }
};

// Национальный номер с нуля не начинается - это trunk prefix для набора внутри
// страны, в E.164 ему места нет.
const stripTrunkPrefix = (digits) => digits.replace(/^0+/, "");

const twoStepPhoneInput = document.querySelector(".two-step-phone-input");

const geoIpLookup = (success, failure) => {
  if (geoData && geoData.countryCode) {
    success(geoData.countryCode);
  } else {
    success("PL");
  }
};

const baseOptions = {
  initialCountry: "auto",
  separateDialCode: true,
  useFullscreenPopup: false,
  autoPlaceholder: "aggressive",
  loadUtils: () => import("intl-tel-input/utils"),
  geoIpLookup,
  customPlaceholder: function (selectedCountryPlaceholder) {
    return selectedCountryPlaceholder.replace(/[0-9]/g, "X");
  },
};

// Страны с SMS-провайдером ГБ (phoneOtpCountries); null — без ограничения.
let onlyCountries = null;

const withOtpCountries = (extra = {}) => ({
  ...baseOptions,
  ...(onlyCountries && { onlyCountries }),
  ...extra,
});

const fixItiLTR = () => {
  const container = twoStepPhoneInput
    .closest(".iti")
    ?.querySelector(".iti__country-container");
  if (container) {
    container.style.left = "0px";
    container.style.right = "auto";
  }
};

export let twoStepiti = intlTelInput(twoStepPhoneInput, baseOptions);
fixItiLTR();

let currentFormat = null;

const updatePhoneFormat = () => {
  const placeholder = twoStepPhoneInput.getAttribute("placeholder");
  if (!placeholder) return;
  currentFormat = placeholder;
};

// Позиция сразу за n-й цифрой отформатированной строки (n=0 - самое начало).
// Нужна, чтобы вернуть курсор туда же, где он стоял до переформатирования.
const caretAfterDigits = (text, n) => {
  if (n <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] >= "0" && text[i] <= "9" && ++seen === n) return i + 1;
  }
  return text.length;
};

const formatPhoneValue = () => {
  // Курсор считаем В ЦИФРАХ, а не в символах: разделители при переформатировании
  // сдвигаются, а количество цифр слева от курсора - нет. Без этого курсор
  // улетал в конец номера при любой правке в середине.
  const selStart =
    twoStepPhoneInput.selectionStart ?? twoStepPhoneInput.value.length;
  const digitsBeforeCaret = (
    twoStepPhoneInput.value.slice(0, selStart).match(/\d/g) || []
  ).length;

  const countryCode = twoStepiti.getSelectedCountryData().iso2?.toUpperCase();
  const maxDigits = getMaxDigitsForCountry(countryCode);
  const raw = stripTrunkPrefix(twoStepPhoneInput.value.replace(/\D/g, ""));
  const digits = raw.slice(0, maxDigits);

  if (digits.length === 0) {
    twoStepPhoneInput.value = "";
    return;
  }

  // Цифр могло стать меньше, чем было слева от курсора (обрезка по maxDigits
  // или снятие ведущего нуля) - прижимаем к последней цифре.
  const caretDigits = Math.min(digitsBeforeCaret, digits.length);

  if (!currentFormat) {
    twoStepPhoneInput.value = digits;
    twoStepPhoneInput.setSelectionRange(caretDigits, caretDigits);
    return;
  }

  const templateDigits = (currentFormat.match(/X/g) || []).length;

  let formatted = "";
  let digitIndex = 0;

  for (let i = 0; i < currentFormat.length; i++) {
    if (currentFormat[i] === "X") {
      if (digitIndex < digits.length) {
        formatted += digits[digitIndex++];
      } else {
        formatted += "X";
      }
    } else {
      formatted += currentFormat[i];
    }
  }

  if (digits.length > templateDigits) {
    formatted += digits.slice(templateDigits);
  }

  twoStepPhoneInput.value = formatted;
  const caret = caretAfterDigits(formatted, caretDigits);
  twoStepPhoneInput.setSelectionRange(caret, caret);
};

window.addEventListener("geoReady", (e) => {
  const countryCode = e.detail?.countryCode?.toLowerCase() || "pl";
  safeRecreateIti(countryCode);
});

// | ПОКАЗ ТЕЛЕФОНА (phoneOtpCountries)
// Блок телефона (шаг 4) виден в разметке, прячем его только по решению «hidden».
// Решение — по гео-стране (geoData), а не по стране адреса на шаге 4.
// Гео в списке — показываем с выпадашкой только из стран списка. Гео не в
// списке — скрываем: номер всё равно не сохранится, регистрация идёт
// с phone="" (twoStepForm.js исключает телефон из валидации шага 4).
// Списка нет (ошибка, таймаут 2 с) — показываем как раньше.
// Если игрок уже что-то ввёл в телефон — не прячем.
// Решение принимается один раз; нет решения за 2,5 с — показываем как раньше.
const DECIDE_TIMEOUT_MS = 2500;
let phoneState = "pending";

const setPhoneState = (state) => {
  if (phoneState === state) return;
  phoneState = state;
  window.__phoneDecided = true;
  const phoneGroup = twoStepPhoneInput.closest(".two-step-group-phone");
  if (phoneGroup) phoneGroup.style.display = state === "hidden" ? "none" : "";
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
    withOtpCountries({ initialCountry }),
  );
  itiAlive = true;
  fixItiLTR();
  currentFormat = null;
};

// Пересоздание, которое не бросает: упавший iti не должен ломать смену языка.
function safeRecreateIti(initialCountry) {
  try {
    recreateIti(initialCountry);
  } catch {
    currentFormat = null;
  }
}

setTimeout(() => decidePhone("shown"), DECIDE_TIMEOUT_MS);

otpCountriesReady.then((otpCountries) => {
  if (phoneState !== "pending") return;
  const geoCountry = (geoData?.countryCode || "PL").toLowerCase();
  if (!otpCountries) return decidePhone("shown");
  if (!otpCountries.has(geoCountry)) {
    return decidePhone(twoStepPhoneInput.value.trim() ? "shown" : "hidden");
  }

  try {
    onlyCountries = [...otpCountries];
    recreateIti(geoCountry);
  } catch {
    onlyCountries = null;
    safeRecreateIti(geoCountry);
  }
  decidePhone("shown");
});

twoStepPhoneInput.addEventListener("focus", updatePhoneFormat);
twoStepPhoneInput.addEventListener("input", formatPhoneValue);
twoStepPhoneInput.addEventListener("countrychange", () => {
  currentFormat = null;
  twoStepPhoneInput.value = "";
  updatePhoneFormat();
});

export function updateTelInputLanguage() {
  let currentCountry;
  try {
    currentCountry = twoStepiti.getSelectedCountryData().iso2;
  } catch {}
  safeRecreateIti(currentCountry || "auto");
}
