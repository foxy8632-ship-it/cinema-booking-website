export const SCREEN_PRESETS = [
  { id: "4dx", label: "4DX", categories: [{ name: "Normal", price: 550 }, { name: "Honey Moon", price: 650 }], rows: 7, seatsPerRow: 12 },
  { id: "gls", label: "GLS", categories: [{ name: "Normal", price: 240 }, { name: "Premium", price: 270 }, { name: "Opera Chair", price: 700 }], rows: 12, seatsPerRow: 18 },
  { id: "screen-x", label: "Screen X", categories: [{ name: "Honey Moon", price: 340 }, { name: "Premium", price: 390 }], rows: 9, seatsPerRow: 18 },
  { id: "led", label: "LED", categories: [{ name: "Normal", price: 300 }, { name: "Premium", price: 330 }], rows: 8, seatsPerRow: 20 },
  { id: "dolby-atmos", label: "Dolby Atmos", categories: [{ name: "Normal", price: 300 }, { name: "Premium", price: 330 }], rows: 8, seatsPerRow: 20 },
  { id: "vip-cinema", label: "VIP Cinema", categories: [{ name: "Ultimate", price: 1400 }, { name: "Ultimate Double", price: 2800 }], rows: 5, seatsPerRow: 8 },
  { id: "custom", label: "Normal screen", categories: [{ name: "Normal", price: 150 }, { name: "Honey Moon", price: 300 }, { name: "Opera Chair", price: 250 }], rows: 5, seatsPerRow: 10 },
];

const PRESET_BY_ID = new Map(SCREEN_PRESETS.map((preset) => [preset.id, preset]));

export function inferScreenType(name = "") {
  const normalized = String(name).trim().toLocaleLowerCase().replace(/\s+/g, " ");
  const preset = SCREEN_PRESETS.find((item) => item.id !== "custom" && item.label.toLocaleLowerCase() === normalized);
  return preset?.id || "custom";
}

export function getScreenPreset(screenType, name) {
  return PRESET_BY_ID.get(String(screenType || "")) || PRESET_BY_ID.get(inferScreenType(name)) || PRESET_BY_ID.get("custom");
}

export function buildSeatLayout(screenType, prices, name) {
  const preset = getScreenPreset(screenType, name);
  const rows = [];
  for (let rowIndex = 0; rowIndex < preset.rows; rowIndex++) {
    const rowLabel = String.fromCharCode(65 + rowIndex);
    for (let seatIndex = 0; seatIndex < preset.seatsPerRow; seatIndex++) {
      let category = preset.categories[0].name;
      const centerStart = Math.floor(preset.seatsPerRow * 0.35);
      const centerEnd = Math.ceil(preset.seatsPerRow * 0.65);
      const inCenter = seatIndex >= centerStart && seatIndex < centerEnd;

      if (preset.id === "4dx") {
        if (rowIndex >= 3 && inCenter) category = "Honey Moon";
      } else if (preset.id === "gls") {
        if (rowIndex <= 1 && inCenter) category = "Opera Chair";
        else if (rowIndex <= 4 && inCenter) category = "Premium";
      } else if (preset.id === "screen-x") {
        if (rowIndex >= 3 && inCenter) category = "Premium";
      } else if (preset.id === "led" || preset.id === "dolby-atmos") {
        if (rowIndex <= 2 && inCenter) category = "Premium";
      } else if (preset.id === "vip-cinema") {
        if (rowIndex === 0 && seatIndex >= 2 && seatIndex <= 5) category = "Ultimate Double";
      } else if (preset.id === "custom") {
        if (rowIndex < 2) category = "Opera Chair";
        else if (rowIndex === 4) category = "Honey Moon";
      }

      rows.push({ rowLabel, seatNumber: seatIndex + 1, category, price: Number(prices[category]) });
    }
  }
  return rows;
}

