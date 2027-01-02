(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MinimalNotesSearch = factory();
})(typeof window === "object" ? window : globalThis, function () {
  "use strict";

  function getSearchDateRange(value, offsetMs) {
    const match = String(value || "").trim().match(/^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?$/);
    if (!match) {
      return null;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = match[3] ? Number(match[3]) : 1;
    if (month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    const start = new Date(Date.UTC(year, month - 1, day));
    if (!Number.isFinite(start.getTime()) || start.getUTCMonth() !== month - 1) {
      return null;
    }
    const end = match[3]
      ? Date.UTC(year, month - 1, day + 1)
      : Date.UTC(year, month, 1);
    return { start: start.getTime() - offsetMs, end: end - offsetMs - 1 };
  }

  function monthDaySearchParts(value) {
    const match = String(value || "").trim().match(/^(\d{1,2})\.(\d{1,2})$/);
    if (!match) { return null; }
    const month = Number(match[1]); const day = Number(match[2]);
    const date = new Date(2000, month - 1, day);
    return month >= 1 && month <= 12 && day >= 1 && date.getMonth() === month - 1
      ? { month: month, day: day } : null;
  }

  function searchTextMatches(value, keyword) {
    const text = String(value || "").toLowerCase();
    const parts = monthDaySearchParts(keyword);
    if (!parts) { return text.includes(String(keyword || "").toLowerCase()); }
    return new RegExp("(^|[^\\d])0?" + parts.month + "\\.0?" + parts.day + "(?!\\d)").test(text);
  }

  function normalizeSearchToken(value) {
    const parts = monthDaySearchParts(value);
    return parts ? parts.month + "." + parts.day : String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
  }

  function getDateSearchTokens(value, primaryLabel, weekday) {
    if (!value || !Number.isFinite(new Date(value).getTime())) {
      return [];
    }

    const date = new Date(value);
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    const monthText = String(month);
    const dayText = String(day);
    const paddedMonth = monthText.padStart(2, "0");
    const paddedDay = dayText.padStart(2, "0");
    const longWeekday = weekday ? weekday.replace("周", "星期") : "";
    const chineseMonth = [
      "一月", "二月", "三月", "四月", "五月", "六月",
      "七月", "八月", "九月", "十月", "十一月", "十二月"
    ][month - 1] || "";
    const monthTokens = [
      monthText + "月",
      paddedMonth + "月",
      monthText + "月份",
      paddedMonth + "月份",
      chineseMonth,
      year + "/" + monthText,
      year + "/" + paddedMonth,
      year + "-" + monthText,
      year + "-" + paddedMonth,
      year + "." + monthText,
      year + "." + paddedMonth,
      year + " " + monthText + "月",
      year + " " + paddedMonth + "月",
      year + "年" + monthText + "月",
      year + "年" + paddedMonth + "月",
      year + "年" + monthText + "月份",
      year + "年" + paddedMonth + "月份"
    ];
    const dateTokens = [
      primaryLabel,
      monthText + "/" + dayText,
      paddedMonth + "/" + paddedDay,
      monthText + "." + dayText,
      paddedMonth + "." + paddedDay,
      monthText + "月" + dayText,
      monthText + "月" + dayText + "日",
      year + "/" + monthText + "/" + dayText,
      year + "/" + paddedMonth + "/" + paddedDay,
      year + "." + monthText + "." + dayText,
      year + "." + paddedMonth + "." + paddedDay,
      year + "-" + monthText + "-" + dayText,
      year + "-" + paddedMonth + "-" + paddedDay,
      year + "年" + monthText + "月" + dayText,
      year + "年" + paddedMonth + "月" + paddedDay,
      year + "年" + monthText + "月" + dayText + "日"
    ];
    const weekdayTokens = [weekday, longWeekday].filter(Boolean);
    const parts = monthTokens.concat(dateTokens, weekdayTokens);

    dateTokens.forEach(function (dateToken) {
      if (!dateToken) {
        return;
      }
      weekdayTokens.forEach(function (weekdayToken) {
        parts.push(dateToken + " " + weekdayToken);
        parts.push(dateToken + weekdayToken);
      });
    });

    return parts.filter(function (part, index) {
      return part && parts.indexOf(part) === index;
    });
  }

  // All generated date tokens contain digits except Chinese months and weekdays.
  function mayMatchDate(value) {
    return /\d|^(?:周|星期)[一二三四五六日]$|^[一二三四五六七八九十]{1,2}月$/.test(String(value || "").trim());
  }

  return { getSearchDateRange, monthDaySearchParts, searchTextMatches, normalizeSearchToken, getDateSearchTokens, mayMatchDate };
});
