export function validateSeatLayout(value) {
  if (!value || typeof value !== "object" || !Array.isArray(value.categories) || !Array.isArray(value.rows)) return { error: "Provide seat rows and seat categories." };
  if (value.categories.length < 1 || value.categories.length > 10) return { error: "A layout must have between 1 and 10 seat categories." };
  const categoryIds = new Set();
  const categoryNames = new Set();
  const categories = [];
  for (const item of value.categories) {
    const id = String(item?.id || "").trim();
    const name = String(item?.name || "").trim();
    const price = Number(item?.price);
    const color = String(item?.color || "");
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id) || !name || name.length > 40 || !Number.isSafeInteger(price) || price < 1 || price > 99999999 || !/^#[0-9a-fA-F]{6}$/.test(color)) return { error: "Check each category name, color, and whole-number price." };
    const nameKey = name.toLocaleLowerCase();
    if (categoryIds.has(id) || categoryNames.has(nameKey)) return { error: "Category IDs and names must be unique." };
    categoryIds.add(id);
    categoryNames.add(nameKey);
    categories.push({ id, name, price, color, paired: Boolean(item?.paired) });
  }
  if (value.rows.length < 1 || value.rows.length > 60) return { error: "A layout must have between 1 and 60 rows." };
  const rowNames = new Set();
  const rowIds = new Set();
  let totalSeats = 0;
  let maxColumn = 0;
  const rows = [];
  for (const [rowIndex, item] of value.rows.entries()) {
    const id = String(item?.id || `row-${rowIndex + 1}`).trim();
    const label = String(item?.label || "").trim().toUpperCase();
    const leftMargin = Number(item?.leftMargin ?? 0);
    const rightMargin = Number(item?.rightMargin ?? 0);
    const spacingAfter = Number(item?.spacingAfter ?? 0);
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/i.test(id) || rowIds.has(id) || !/^[A-Z0-9]{1,4}$/.test(label) || rowNames.has(label) || !Array.isArray(item?.seats) || item.seats.length > 100 || !Number.isSafeInteger(leftMargin) || !Number.isSafeInteger(rightMargin) || !Number.isFinite(spacingAfter) || !Number.isInteger(spacingAfter * 2) || leftMargin < 0 || leftMargin > 40 || rightMargin < 0 || rightMargin > 40 || spacingAfter < 0 || spacingAfter > 20) return { error: "Use unique row IDs and labels, no more than 100 seats per row, margins from 0 to 40 seats, and row spacing from 0 to 20 row heights in half-row increments." };
    rowIds.add(id);
    rowNames.add(label);
    const numbers = new Set();
    const positions = new Set();
    const seats = [];
    for (const seat of item.seats) {
      const number = Number(seat?.number);
      const position = Number(seat?.position);
      const categoryId = String(seat?.categoryId || "");
      if (!Number.isSafeInteger(number) || number < 1 || number > 999 || !Number.isSafeInteger(position) || position < 1 || position > 120 || !categoryIds.has(categoryId)) return { error: "Seat numbers, positions, or categories are invalid." };
      if (numbers.has(number) || positions.has(position)) return { error: "Seat numbers and positions must be unique within each row." };
      numbers.add(number);
      positions.add(position);
      maxColumn = Math.max(maxColumn, position);
      seats.push({ number, position, categoryId });
    }
    for (const category of categories.filter((entry) => entry.paired)) {
      const pairedCount = seats.filter((seat) => seat.categoryId === category.id).length;
      if (pairedCount % 2 !== 0) return { error: `Row ${label} must contain an even number of ${category.name} seats because they are sold in pairs.` };
    }
    totalSeats += seats.length;
    if (totalSeats > 1800) return { error: "A screen can have up to 1,800 seats." };
    rows.push({ id, label, leftMargin, rightMargin, spacingAfter, seats: seats.sort((a, b) => a.position - b.position) });
  }
  if (totalSeats < 1) return { error: "Add at least one seat to the screen." };
  const rawAisles = Array.isArray(value.aisles) ? value.aisles : [];
  if (rawAisles.length > 30) return { error: "A screen can have up to 30 vertical aisles." };
  const aisleIds = new Set();
  const aisles = [];
  for (const [index, item] of rawAisles.entries()) {
    const id = String(item?.id || `aisle-${index + 1}`).trim();
    const afterPosition = Number(item?.afterPosition);
    const width = Number(item?.width);
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/i.test(id) || aisleIds.has(id) || !Number.isSafeInteger(afterPosition) || afterPosition < 0 || afterPosition > 120 || !Number.isSafeInteger(width) || width < 1 || width > 20) return { error: "Each aisle needs a unique ID and position (0 to 120) and a width from 1 to 20 seat spaces." };
    aisleIds.add(id);
    aisles.push({ id, afterPosition, width });
  }
  const rawScreen = value.screen && typeof value.screen === "object" ? value.screen : {};
  const screen = { width: Number(rawScreen.width ?? 100), distance: Number(rawScreen.distance ?? 34), alignment: String(rawScreen.alignment || "center") };
  if (!Number.isSafeInteger(screen.width) || screen.width < 25 || screen.width > 200 || !Number.isSafeInteger(screen.distance) || screen.distance < 0 || screen.distance > 500 || !["left", "center", "right"].includes(screen.alignment)) return { error: "Screen width must be 25 to 200%, screen spacing 0 to 500 pixels, and alignment left, center, or right." };
  const presetName = String(value.presetName || "").trim();
  if (!presetName || presetName.length > 80) return { error: "Enter a seat layout preset name from 1 to 80 characters." };
  const gridWidth = Math.max(maxColumn, ...aisles.map((aisle) => aisle.afterPosition), 1) + aisles.reduce((sum, aisle) => sum + aisle.width, 0) + Math.max(0, ...rows.map((row) => row.leftMargin + row.rightMargin));
  if (gridWidth > 200) return { error: "The combined seat grid, margins, and aisles cannot exceed 200 seat spaces." };
  return { layout: { columnCount: maxColumn, presetName, categories, rows, aisles, screen } };
}

