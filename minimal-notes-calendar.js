(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MinimalNotesCalendar = factory();
})(typeof window === "object" ? window : globalThis, function () {
  "use strict";

  function buildHealthCalendarModel(payload, referenceDate, selectedMonth, helpers) {
    const { isValidDate, isHealthCalendarMonthKey, formatLocalDayKey, daysInMonth, getLocalWeekdayIndex } = helpers;
    const now = isValidDate(referenceDate) ? new Date(referenceDate) : new Date();
    const monthParts = isHealthCalendarMonthKey(selectedMonth) ? selectedMonth.split("-").map(Number) : null;
    const year = monthParts ? monthParts[0] : now.getFullYear();
    const monthIndex = monthParts ? monthParts[1] - 1 : now.getMonth();
    const todayKey = formatLocalDayKey(now);
    const monthStartKey = formatLocalDayKey(new Date(year, monthIndex, 1));
    const monthEndKey = formatLocalDayKey(new Date(year, monthIndex, daysInMonth(year, monthIndex)));
    const entryMap = new Map();

    getHealthCalendarEntries(payload).forEach(function (entry) {
      if (entry && typeof entry.date === "string") {
        entryMap.set(entry.date, entry);
      }
    });

    const counts = { good: 0, steady: 0, rest: 0, active: 0 };
    const days = [];
    let daysWithData = 0;
    for (let dayNumber = 1; dayNumber <= daysInMonth(year, monthIndex); dayNumber += 1) {
      const date = formatLocalDayKey(new Date(year, monthIndex, dayNumber));
      const entry = entryMap.get(date);
      const day = buildHealthCalendarDay(date, dayNumber, entry, date > todayKey);
      if (entry) {
        daysWithData += 1;
        counts[day.statusKey] = (counts[day.statusKey] || 0) + 1;
      }
      days.push(day);
    }

    return {
      title: year + "年" + (monthIndex + 1) + "月健康月历",
      note: "斜纹表示当天数据未完整。",
      counts: counts,
      days: days,
      daysWithData: daysWithData,
      firstOffset: getLocalWeekdayIndex(new Date(year, monthIndex, 1)),
      monthStartKey: monthStartKey,
      monthEndKey: monthEndKey
    };
  }

  function getHealthCalendarEntries(payload) {
    if (!payload || typeof payload !== "object") {
      return [];
    }

    const entries = Array.isArray(payload.days)
      ? payload.days
      : (Array.isArray(payload.entries) ? payload.entries : []);

    return entries.slice().sort(function (left, right) {
      return String(left && left.date || "").localeCompare(String(right && right.date || ""));
    });
  }

  function buildHealthCalendarDay(date, dayNumber, entry, future) {
    if (!entry) {
      return {
        date: date,
        dayNumber: dayNumber,
        statusKey: "missing",
        shortLabel: future ? "" : "无数据",
        details: future ? [] : [{ text: "未同步" }],
        tooltip: date + "：无手表数据",
        partial: false,
        future: future
      };
    }

    const metrics = getHealthCalendarMetrics(entry);
    const status = resolveHealthCalendarDayStatus(metrics);
    return {
      date: date,
      dayNumber: dayNumber,
      statusKey: status.key,
      shortLabel: status.short,
      details: formatHealthCalendarDayDetails(metrics, status.key),
      tooltip: buildHealthCalendarTooltip(date, status.label, metrics),
      partial: metrics.partial,
      future: future
    };
  }

  function getHealthCalendarMetrics(entry) {
    if (entry && typeof entry === "object" && !entry.coros && typeof entry.statusKey === "string") {
      const compactActivities = Array.isArray(entry.activities) ? entry.activities : [];
      const directElevationGain = healthNumber(entry.elevationGainMeters);
      const directTrainingLoad = healthNumber(entry.trainingLoad);
      return {
        statusKey: normalizeHealthCalendarStatusKey(entry.statusKey),
        partial: Boolean(entry.partial),
        sleepScore: healthNumber(entry.sleepScore),
        sleepMinutes: healthNumber(entry.sleepMinutes),
        recoveryPct: healthNumber(entry.recoveryPct),
        hrvMs: healthNumber(entry.hrvMs),
        hrvBaselineMs: healthNumber(entry.hrvBaselineMs),
        hrvNormalRangeLowMs: healthNumber(entry.hrvNormalRangeLowMs),
        restingBpm: healthNumber(entry.restingBpm),
        steps: healthNumber(entry.steps),
        exerciseMinutes: healthNumber(entry.exerciseMinutes),
        activeCalories: getHealthCalendarCompactActiveCalories(entry),
        activityLocation: getHealthCalendarActivityLocation(compactActivities),
        elevationGainMeters: directElevationGain != null ? directElevationGain : healthSum(compactActivities.map(function (activity) {
          return healthNumber(activity && activity.elevationGainMeters);
        })),
        trainingLoad: directTrainingLoad != null ? directTrainingLoad : healthSum(compactActivities.map(function (activity) {
          return healthNumber(activity && activity.trainingDetails && activity.trainingDetails.trainingLoad);
        }))
      };
    }

    const coros = entry.coros || {};
    const dailyHealth = coros.dailyHealth || {};
    const sleep = coros.sleep || {};
    const sleepHrv = coros.sleepHrv || {};
    const heartRate = coros.heartRate || {};
    const recovery = coros.recovery || {};
    const activities = Array.isArray(coros.activities) ? coros.activities : [];
    const activeCalories = getHealthCalendarDailyActiveCalories(dailyHealth, activities);

    return {
      statusKey: "",
      partial: entry.dayComplete === false
        || /partial/i.test(String(entry.dataStatus || ""))
        || /partial/i.test(String(dailyHealth.dataStatus || "")),
      sleepScore: healthNumber(sleep.score),
      sleepMinutes: healthNumber(sleep.mainSleepMinutes),
      recoveryPct: healthNumber(recovery.percentage),
      hrvMs: healthNumber(sleepHrv.avgMs),
      hrvBaselineMs: healthNumber(sleepHrv.baselineMs),
      hrvNormalRangeLowMs: healthNumber(sleepHrv.normalRangeLowMs),
      restingBpm: healthNumber(heartRate.restingBpm),
      steps: healthNumber(dailyHealth.steps),
      exerciseMinutes: healthNumber(dailyHealth.exerciseMinutes),
      activeCalories: activeCalories,
      activityLocation: getHealthCalendarActivityLocation(activities),
      elevationGainMeters: healthSum(activities.map(function (activity) {
        return healthNumber(activity && activity.elevationGainMeters);
      })),
      trainingLoad: healthSum(activities.map(function (activity) {
        return healthNumber(activity && activity.trainingDetails && activity.trainingDetails.trainingLoad);
      }))
    };
  }

  function normalizeHealthCalendarStatusKey(value) {
    const key = String(value || "").toLowerCase();
    return ["good", "steady", "rest", "active"].includes(key) ? key : "";
  }

  function getHealthCalendarStatus(statusKey) {
    const key = normalizeHealthCalendarStatusKey(statusKey);
    const statuses = {
      good: { key: "good", label: "状态不错", short: "不错" },
      steady: { key: "steady", label: "平稳", short: "平稳" },
      rest: { key: "rest", label: "需要休息", short: "欠佳" },
      active: { key: "active", label: "活动较多", short: "活动" }
    };
    return statuses[key] || null;
  }

  function getHealthCalendarCompactActiveCalories(entry) {
    const analysisActiveCalories = healthNumber(entry && entry.analysisActiveCalories);
    if (analysisActiveCalories != null) {
      return analysisActiveCalories;
    }

    return healthNumber(entry && entry.activeCalories);
  }

  function getHealthCalendarDailyActiveCalories(dailyHealth, activities) {
    const analysisActiveCalories = healthNumber(dailyHealth && dailyHealth.analysisActiveCalories);
    if (analysisActiveCalories != null) {
      return analysisActiveCalories;
    }

    const rawActiveCalories = healthNumber(dailyHealth && dailyHealth.activeCalories);
    if (rawActiveCalories == null) {
      return null;
    }

    const activeCaloriesDelta = healthSum((Array.isArray(activities) ? activities : []).map(function (activity) {
      return getHealthCalendarActivityAnalysisCalorieDelta(activity);
    }));
    return Math.max(0, Math.round(rawActiveCalories + activeCaloriesDelta));
  }

  function resolveHealthCalendarDayStatus(metrics) {
    return getHealthCalendarStatus(metrics.statusKey) || classifyHealthCalendarDay(metrics);
  }

  function classifyHealthCalendarDay(metrics) {
    const sleepLow = metrics.sleepScore != null && metrics.sleepScore < 70;
    const recoveryLow = metrics.recoveryPct != null && metrics.recoveryPct < 70;
    const hrvLow = metrics.hrvMs != null
      && metrics.hrvNormalRangeLowMs != null
      && metrics.hrvMs < metrics.hrvNormalRangeLowMs;
    const restingHigh = metrics.restingBpm != null && metrics.restingBpm >= 58;
    const highActivity = !metrics.partial && (
      (metrics.exerciseMinutes || 0) >= 90
      || (metrics.steps || 0) >= 15000
      || (metrics.activeCalories || 0) >= 800
      || (metrics.elevationGainMeters || 0) >= 300
      || (metrics.trainingLoad || 0) >= 100
    );
    const hrvGood = metrics.hrvMs == null
      || metrics.hrvBaselineMs == null
      || metrics.hrvMs >= metrics.hrvBaselineMs;
    const restingGood = metrics.restingBpm == null || metrics.restingBpm <= 53;

    if (sleepLow || recoveryLow) {
      return { key: "rest", label: "需要休息", short: "欠佳" };
    }
    if (highActivity) {
      return { key: "active", label: "活动较多", short: "活动" };
    }
    if (hrvLow || restingHigh) {
      return { key: "rest", label: "需要休息", short: "欠佳" };
    }
    if (metrics.sleepScore != null && metrics.sleepScore >= 90
      && (metrics.recoveryPct == null || metrics.recoveryPct >= 90)
      && hrvGood
      && restingGood) {
      return { key: "good", label: "状态不错", short: "不错" };
    }
    return { key: "steady", label: "平稳", short: "平稳" };
  }

  function formatHealthCalendarDayDetails(metrics, statusKey) {
    const details = [];
    const sleepValue = metrics.sleepScore != null ? String(Math.round(metrics.sleepScore)) : "--";
    const restingValue = metrics.restingBpm != null ? String(Math.round(metrics.restingBpm)) : "--";
    const hrvValue = metrics.hrvMs != null ? String(Math.round(metrics.hrvMs)) : "--";

    details.push({
      parts: [
        { label: "睡", value: sleepValue },
        { label: " 静", value: restingValue }
      ]
    });
    details.push({
      parts: [
        { label: "HRV ", value: hrvValue }
      ]
    });
    if (metrics.activityLocation) {
      details.push({
        text: metrics.activityLocation,
        className: "activity-location"
      });
    }
    return details;
  }

  function buildHealthCalendarTooltip(date, label, metrics) {
    const partialText = metrics.partial ? "；当天数据未完整" : "";
    return [
      date + "：" + label + partialText,
      "睡眠 " + formatHealthMetric(metrics.sleepScore, "分") + " / " + formatHealthDuration(metrics.sleepMinutes),
      "恢复 " + formatHealthMetric(metrics.recoveryPct, "%"),
      "HRV " + formatHealthMetric(metrics.hrvMs, "ms") + "，静息心率 " + formatHealthMetric(metrics.restingBpm, "bpm"),
      "步数 " + formatHealthMetric(metrics.steps, "步") + "，运动 " + formatHealthDuration(metrics.exerciseMinutes),
      metrics.activityLocation ? "地点 " + metrics.activityLocation : ""
    ].filter(Boolean).join("；");
  }

  function getHealthCalendarActivityLocation(activities) {
    let bestLocation = "";
    let bestCalories = -Infinity;
    for (let index = 0; index < activities.length; index += 1) {
      const activity = activities[index] || {};
      const location = String(activity.location || activity.place || activity.routeName || "").trim();
      if (!location) {
        continue;
      }

      const calories = getHealthCalendarActivityAnalysisCalories(activity);
      const score = calories == null ? 0 : calories;
      if (!bestLocation || score > bestCalories) {
        bestLocation = location;
        bestCalories = score;
      }
    }
    return bestLocation;
  }

  function getHealthCalendarActivityAnalysisCalories(activity) {
    if (!activity || typeof activity !== "object") {
      return null;
    }

    const direct = healthNumber(activity.analysisCalories);
    if (direct != null) {
      return direct;
    }

    const nested = healthNumber(activity.analysis && activity.analysis.calories);
    if (nested != null) {
      return nested;
    }

    return healthNumber(activity.calories);
  }

  function getHealthCalendarActivityAnalysisCalorieDelta(activity) {
    if (!activity || typeof activity !== "object") {
      return 0;
    }

    const original = healthNumber(activity.calories);
    if (original == null) {
      return 0;
    }

    const direct = healthNumber(activity.analysisCalories);
    if (direct != null) {
      return direct - original;
    }

    const nested = healthNumber(activity.analysis && activity.analysis.calories);
    return nested != null ? nested - original : 0;
  }

  function healthNumber(value) {
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string" && value.trim()) {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  }

  function healthSum(values) {
    return values.reduce(function (total, value) {
      return total + (typeof value === "number" && Number.isFinite(value) ? value : 0);
    }, 0);
  }

  function formatHealthMetric(value, unit) {
    if (value == null || !Number.isFinite(value)) {
      return "暂无";
    }
    return Math.round(value).toLocaleString("zh-CN") + unit;
  }

  function formatHealthDuration(minutes) {
    if (minutes == null || !Number.isFinite(minutes)) {
      return "暂无";
    }
    const total = Math.round(minutes);
    const hours = Math.floor(total / 60);
    const rest = total % 60;
    if (!hours) {
      return rest + "分钟";
    }
    return hours + "小时" + (rest ? rest + "分钟" : "");
  }

  return { buildHealthCalendarModel, getHealthCalendarEntries };
});
