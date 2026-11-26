// Shared by host and guest so a guest's screen matches their bubble color.
window.PopColors = (() => {
  // 60 colors: pastel, vivid and neon, interleaved so neighbours differ.
  // All light enough for the dark bubble text.
  const COLORS = [
    '#ffd6e0', '#f37d68', '#ff4133', '#ffc9c9', '#68f38b', '#7a7eff',
    '#ffd8c2', '#b28ef6', '#4eff33', '#ffe0cc', '#f3a668', '#ff3363',
    '#ffe5b4', '#68f3b4', '#7aa6ff', '#fff3b0', '#d18ef6', '#8bff33',
    '#f4f7b5', '#f3d068', '#ff33a0', '#e6f7b8', '#68f3de', '#5cc3ff',
    '#d4f8c4', '#ec68f3', '#c9ff33', '#c8f5d8', '#ecf368', '#ff33dd',
    '#d9fff0', '#68def3', '#33f1ff', '#c2f0e8', '#f368d0', '#fff833',
    '#c4f1f9', '#c2f368', '#e433ff', '#c9e6ff', '#8ec7f6', '#33ffcf',
    '#cfe0ff', '#f368a6', '#ffbb33', '#d6d8ff', '#99f368', '#c47dff',
    '#e3d4ff', '#8ea8f6', '#33ff92', '#efd2ff', '#f3687d', '#ff7e33',
    '#ffd4f4', '#6ff368', '#9f7dff', '#ffd0e8', '#938ef6', '#33ff55',
  ];

  function colorFor(id) {
    let h = 0;
    for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return COLORS[h % COLORS.length];
  }

  return { COLORS, colorFor };
})();
