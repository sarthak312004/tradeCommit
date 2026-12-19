// Colors for the lines of a multi-series equity curve: fixed hex values so they read on both themes.
// Lines from the third onwards are also dashed, so a legend never depends on color alone.
export const SERIES_COLORS = ['#0ea5e9', '#10b981', '#f59e0b', '#a78bfa', '#fb7185']
export const seriesColor = (index) => SERIES_COLORS[index % SERIES_COLORS.length]
