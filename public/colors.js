// Shared by host and guest so a guest's screen matches their bubble color.
window.PopColors = (() => {
  const COLORS = [
    '#ffd6e0', '#ffc9c9', '#ffd8c2', '#ffe0cc', '#ffe5b4',
    '#fff3b0', '#f4f7b5', '#e6f7b8', '#d4f8c4', '#c8f5d8',
    '#d9fff0', '#c2f0e8', '#c4f1f9', '#c9e6ff', '#cfe0ff',
    '#d6d8ff', '#e3d4ff', '#efd2ff', '#ffd4f4', '#ffd0e8',
  ];

  function colorFor(id) {
    let h = 0;
    for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return COLORS[h % COLORS.length];
  }

  return { COLORS, colorFor };
})();
