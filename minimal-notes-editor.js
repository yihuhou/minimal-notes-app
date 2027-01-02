(function (root) {
  "use strict";
  // Drafts live in this tab only. They must never enter a backup, a revision
  // or a GitHub request just because the browser restored a form.
  const KEY = "minimal-notes-unsent-v1";
  const contextual = ["journal", "todo", "meeting", "deadline", "idea"];

  function install({ state, input, type, time, notice, discard, warn, recoverIdea }) {
    let draft = {};
    let failed = false;
    let scope = "";
    let frame = 0;
    const enabled = () => scope && !state.sessionOnly && !state.remote.temporary;

    function resize() {
      frame = 0;
      const journal = type.value === "journal" || (type.value === "auto" && state.filter === "journal");
      if (!input.value || (!journal && !input.value.includes("\n"))) {
        input.style.removeProperty("height");
        return;
      }
      // CSS limits very long entries to a scrollable portion of the viewport.
      input.style.height = "auto";
      const border = input.offsetHeight - input.clientHeight;
      input.style.height = (input.scrollHeight + border) + "px";
    }

    function scheduleResize() {
      if (!frame) frame = root.requestAnimationFrame(resize);
    }

    function write() {
      if (!enabled()) return;
      try {
        if (draft.quick || draft.idea) root.sessionStorage.setItem(KEY, JSON.stringify({ scope, ...draft }));
        else root.sessionStorage.removeItem(KEY);
        failed = false;
      } catch (error) {
        if (!failed) warn("草稿暂时无法保存，离开前请先提交或复制文字。");
        failed = true;
      }
    }

    function capture() {
      scheduleResize();
      if (!enabled()) return;
      if (input.value) {
        draft.quick = { value: input.value, type: type.value, time: time.value, filter: state.filter };
      } else {
        delete draft.quick;
        notice.hidden = true;
      }
      write();
    }

    function resetFields() {
      input.value = "";
      time.value = "";
      type.value = "auto";
      notice.hidden = true;
      resize();
    }

    function resetSession() {
      draft = {};
      failed = false;
      scope = "";
      try { root.sessionStorage.removeItem(KEY); } catch (error) { /* Unavailable. */ }
      resetFields();
    }

    function startSession() {
      if (state.sessionOnly || state.remote.temporary) { resetSession(); return; }
      const remote = state.remote;
      scope = remote.enabled ? JSON.stringify([remote.repo, remote.branch, remote.path]) : "local";
      let saved;
      try {
        saved = JSON.parse(root.sessionStorage.getItem(KEY) || "null");
      } catch (error) { return; }
      if (!saved) return;
      if (saved.scope !== scope) { write(); return; }
      const quick = saved.quick;
      if (quick && typeof quick.value === "string" && quick.value &&
          !(quick.recordId && state.records.some(record => record.id === quick.recordId))) {
        draft.quick = quick;
        input.value = quick.value;
        type.value = contextual.includes(quick.type) ? quick.type : "auto";
        time.value = quick.time || "";
        if (contextual.includes(quick.filter)) state.filter = quick.filter;
        notice.hidden = false;
        scheduleResize();
      }
      if (saved.idea && typeof saved.idea.value === "string" && saved.idea.value.trim()) {
        const record = state.records.find(item => item.id === saved.idea.id);
        if (!record || record.text !== saved.idea.value) {
          try {
            recoverIdea(saved.idea.value);
          } catch (error) {
            draft.idea = saved.idea;
            warn("想法草稿仍在本页缓存中，清理本机空间后请刷新恢复。");
          }
        }
      }
      write();
    }

    function saveIdea(id, value) {
      if (!enabled()) return;
      if (value) draft.idea = { id, value };
      else if (draft.idea && draft.idea.id === id) delete draft.idea;
      write();
    }

    function submitted(recordId, saved) {
      if (saved) delete draft.quick;
      else if (draft.quick) draft.quick.recordId = recordId;
      write();
      resetFields();
    }

    function savedRetry() {
      if (draft.quick && draft.quick.recordId && state.records.some(r => r.id === draft.quick.recordId)) delete draft.quick;
      if (draft.idea && state.records.some(r => r.id === draft.idea.id && r.text === draft.idea.value)) delete draft.idea;
      write();
    }

    discard.addEventListener("click", () => {
      if (!root.confirm("舍弃这段尚未提交的草稿？")) return;
      submitted("", true);
      input.focus();
    });
    input.addEventListener("input", capture);
    input.addEventListener("compositionend", capture);
    type.addEventListener("change", capture);
    time.addEventListener("input", capture);
    time.addEventListener("change", capture);
    root.addEventListener("resize", scheduleResize);
    if (root.ResizeObserver) {
      let width = input.clientWidth;
      new root.ResizeObserver(() => {
        if (width !== input.clientWidth) { width = input.clientWidth; scheduleResize(); }
      }).observe(input);
    }
    return { startSession, resetSession, submitted, savedRetry, saveIdea, capture,
      resize: scheduleResize,
      hasDraft: () => Boolean(input.value || draft.quick || draft.idea),
      needsWarning: () => (!enabled() || failed) && Boolean(input.value || draft.idea) };
  }
  root.MinimalNotesEditor = { install };
})(window);
