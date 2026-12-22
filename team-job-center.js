(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchTeamJobCenter = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const RUNNING = "running";
  const SUCCEEDED = "succeeded";
  const FAILED = "failed";
  const CANCELLED = "cancelled";

  function create({ onChange, now = Date.now } = {}) {
    const jobs = new Map();
    let sequence = 0;

    function readProgress(job) {
      try {
        return job.progress?.() ?? null;
      } catch {
        return null;
      }
    }

    function snapshotOf(job) {
      return {
        ...job,
        progress: readProgress(job),
      };
    }

    function find(id) {
      return jobs.get(id) ?? null;
    }

    function requireJob(id) {
      const job = find(id);
      if (!job) throw new Error(`任务不存在：${id}`);
      return job;
    }

    function notify() {
      onChange?.();
    }

    function snapshot() {
      const rows = [...jobs.values()].map(snapshotOf);
      const running = rows.filter(job => job.status === RUNNING);
      const unseen = rows.filter(job => job.seen === false
        && (job.status === SUCCEEDED || job.status === FAILED));
      const latest = rows.at(-1) ?? null;
      const summary = running.length
        ? { activeCount: running.length, job: running.at(-1) }
        : unseen.length ? { activeCount: 0, job: unseen.at(-1) } : null;
      return { jobs: rows, running, latest, unseen, summary };
    }

    function start({ tab, label, scope = "", focus = null, progress = () => null, cancel = () => {} }) {
      if ([...jobs.values()].some(job => job.tab === tab && job.status === RUNNING)) {
        throw new Error(`标签 ${tab} 已有任务`);
      }
      for (const [id, job] of jobs) {
        if (job.tab === tab && job.status !== RUNNING) jobs.delete(id);
      }
      const job = {
        id: `team-job-${++sequence}`,
        tab,
        label,
        scope,
        focus,
        status: RUNNING,
        progress,
        cancel,
        startedAt: now(),
        finishedAt: null,
        error: null,
        seen: true,
      };
      jobs.set(job.id, job);
      notify();
      return snapshotOf(job);
    }

    function update(id, patch) {
      const job = requireJob(id);
      if (job.status === RUNNING) {
        if (patch.progress) job.progress = patch.progress;
        if (patch.cancel) job.cancel = patch.cancel;
        for (const key of ["label", "scope", "focus"]) {
          if (Object.hasOwn(patch, key)) job[key] = patch[key];
        }
      }
      notify();
      return snapshotOf(job);
    }

    function finish(id, status, error = null) {
      const job = requireJob(id);
      if (job.status !== RUNNING) return snapshotOf(job);
      job.status = status;
      job.finishedAt = now();
      job.error = error;
      job.seen = false;
      notify();
      return snapshotOf(job);
    }

    function succeed(id, { cached = false } = {}) {
      const job = requireJob(id);
      if (job.status === RUNNING && cached) job.cached = true;
      return finish(id, SUCCEEDED);
    }

    function fail(id, error) {
      return finish(id, FAILED, error?.message || String(error || "计算失败"));
    }

    function cancel(id) {
      const job = requireJob(id);
      if (job.status !== RUNNING) return snapshotOf(job);
      job.status = CANCELLED;
      job.finishedAt = now();
      job.seen = true;
      try {
        job.cancel?.();
      } finally {
        notify();
      }
      return snapshotOf(job);
    }

    function markSeen(id) {
      const job = requireJob(id);
      job.seen = true;
      notify();
      return snapshotOf(job);
    }

    function remove(id) {
      const job = find(id);
      if (!job || job.status === RUNNING) return null;
      jobs.delete(id);
      notify();
      return snapshotOf(job);
    }

    function forTab(tab) {
      const job = [...jobs.values()].findLast(row => row.tab === tab);
      return job ? snapshotOf(job) : null;
    }

    return {
      start,
      get: id => {
        const job = find(id);
        return job ? snapshotOf(job) : null;
      },
      update,
      succeed,
      fail,
      cancel,
      markSeen,
      remove,
      forTab,
      snapshot,
    };
  }

  return { create };
});
