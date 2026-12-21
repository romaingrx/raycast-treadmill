export interface Bar {
  label: string;
  steps: number;
}

const WIDTH = 440;
const HEIGHT = 190;
const TOP = 26;
const BASELINE = HEIGHT - 26;
const BAR_WIDTH = 24;
const RADIUS = 4;

/** Left of the bars, for the goal. */
const MARGIN = 48;
const LABEL_GAP = 6;
const LABEL_HEIGHT = 12;

const THEMES = {
  light: { ink: "#191919", muted: "#666666", bar: "#257de0" },
  dark: { ink: "#efefef", muted: "#9c9c9c", bar: "#338ced" },
} as const;
const OTHER_DAYS_OPACITY = 0.45;

/** Draws the steps of each day against the goal, as an SVG. The last day stands out. */
export function weekChart(bars: Bar[], goal: number, appearance: keyof typeof THEMES): string {
  const theme = THEMES[appearance];
  const highest = Math.max(goal, ...bars.map(({ steps }) => steps));
  const y = (steps: number) => BASELINE - (steps / highest) * (BASELINE - TOP);
  const slot = (WIDTH - MARGIN) / bars.length;

  /** Above the bar, and above the line of the goal if it would cross that. */
  const labelY = (steps: number) => {
    const above = y(steps) - LABEL_GAP;
    const crosses = above > y(goal) - LABEL_GAP && above - LABEL_HEIGHT < y(goal);
    return crosses ? y(goal) - LABEL_GAP : above;
  };

  const text = (x: number, at: number, fill: string, content: string, anchor = "middle") =>
    `<text x="${x}" y="${at}" fill="${fill}" text-anchor="${anchor}">${content}</text>`;

  const columns = bars.map(({ label, steps }, index) => {
    const isLast = index === bars.length - 1;
    const center = MARGIN + slot * (index + 0.5);
    const ink = isLast ? theme.ink : theme.muted;
    const bar = column(center - BAR_WIDTH / 2, y(steps), theme.bar, isLast ? 1 : OTHER_DAYS_OPACITY);
    return (
      text(center, HEIGHT - 8, ink, label) +
      (steps > 0 ? bar + text(center, labelY(steps), ink, steps.toLocaleString("en-US")) : "")
    );
  });

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" ` +
    `font-family="-apple-system, sans-serif" font-size="12">` +
    `<path d="M${MARGIN} ${BASELINE}H${WIDTH}" stroke="${theme.muted}" stroke-opacity="0.5"/>` +
    columns.join("") +
    `<path d="M${MARGIN} ${y(goal)}H${WIDTH}" stroke="${theme.muted}" stroke-width="1.5" stroke-dasharray="6 4"/>` +
    text(0, y(goal) - 3, theme.muted, "Goal", "start") +
    text(0, y(goal) + 11, theme.muted, goal.toLocaleString("en-US"), "start") +
    "</svg>"
  );
}

/** Round at the top only, as it stands on the baseline. */
function column(x: number, top: number, fill: string, opacity: number): string {
  const radius = Math.min(RADIUS, BASELINE - top);
  const right = x + BAR_WIDTH;
  return (
    `<path fill="${fill}" fill-opacity="${opacity}" d="M${x} ${BASELINE}V${top + radius}Q${x} ${top} ${x + radius} ${top}` +
    `H${right - radius}Q${right} ${top} ${right} ${top + radius}V${BASELINE}Z"/>`
  );
}
