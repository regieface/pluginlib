export function createProjectAutosave(save, { schedule = setTimeout, cancel = clearTimeout } = {}) {
  let pending = null;
  return function update(service, revisionId) {
    if (pending && pending.service === service && pending.revisionId === revisionId) return;
    if (pending) cancel(pending.timer);
    pending = null;
    if (!service) return;
    const request = { service, revisionId };
    pending = request;
    request.timer = schedule(() => {
      if (pending !== request) return;
      pending = null;
      return save(service, revisionId);
    }, 5000);
  };
}
