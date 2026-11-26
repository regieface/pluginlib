/** Model-only selector shared by horizontal and vertical builders. */
export function chainSelectionAfterClick(order, selected, anchor, clicked, modifiers = {}) {
  if (!Array.isArray(order) || !order.includes(clicked)) throw new Error('Chaîne inconnue.');
  const valid = [...new Set(selected)].filter(id => order.includes(id));
  const additive = Boolean(modifiers.metaKey || modifiers.ctrlKey);
  if (modifiers.shiftKey) {
    const base = order.includes(anchor) ? anchor : (valid[0] || clicked);
    const a = order.indexOf(base), b = order.indexOf(clicked);
    return { ids: order.slice(Math.min(a, b), Math.max(a, b) + 1), anchor: base, primary: clicked };
  }
  if (additive) {
    const current = new Set(valid);
    if (current.has(clicked)) current.delete(clicked);
    else current.add(clicked);
    const ids = order.filter(id => current.has(id));
    return { ids, anchor: ids.includes(clicked) ? clicked : (ids.at(-1) || null),
      primary: ids.includes(clicked) ? clicked : (ids.at(-1) || null) };
  }
  return { ids: [clicked], anchor: clicked, primary: clicked };
}

export function commonChainValue(values) {
  if (!values.length) return { mixed: false, value: undefined };
  const first = values[0] ?? null;
  return values.every(value => (value ?? null) === first)
    ? { mixed: false, value: first }
    : { mixed: true, value: undefined };
}
