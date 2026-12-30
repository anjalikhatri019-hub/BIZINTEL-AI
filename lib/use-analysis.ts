import { useEffect, useMemo, useState } from "react";
import { analyse, initial, profile, sample, stamp, timeLabel, type Analysis, type Config, type Sheet } from "./analytics";
const fallback = sample();
const blank = { a: analyse(fallback, initial(fallback)), p: profile(fallback) };
export function useAnalysis(sheet: Sheet, inputConfig: Config) {
  // Forecast controls do not change historical aggregation. Preserve that calculation
  // while a scenario slider or target input changes, especially for worker-sized data.
  const config = useMemo<Config>(() => ({ ...inputConfig, forecast: undefined }), [
    inputConfig.value, inputConfig.cost, inputConfig.date, inputConfig.group,
    inputConfig.unit, inputConfig.time, inputConfig.filter, inputConfig.order,
    inputConfig.from, inputConfig.to, inputConfig.filters,
  ]);
  const large = sheet.rows.length * sheet.headers.length > 50000;
  const [result, set] = useState<{ sheet: Sheet; config: Config; a: Analysis; p: ReturnType<typeof profile> }>();
  const [error, setError] = useState("");
  const small = useMemo(() => large ? null : { a: analyse(sheet, config), p: profile(sheet) }, [sheet, config, large]);
  useEffect(() => {
    if (!large) return;
    setError("");
    const worker = new Worker(new URL("./analysis.worker.ts", import.meta.url));
    worker.onmessage = ({ data }) => {
      if (data.error) { setError(data.error); return; }
      const a = data.analysis as Analysis;
      a.labelAt = (k: number) => a.weekly ? stamp(Date.UTC(1970, 0, 5) + k * 7 * 86400000) : timeLabel(k);
      set({ sheet, config, a, p: data.quality });
    };
    worker.onerror = () => setError("Could not calculate this dataset. Refresh or import a smaller table.");
    worker.postMessage({ sheet, config });
    return () => worker.terminate();
  }, [sheet, config, large]);
  return { ...(small || result || blank), calculating: large && (result?.sheet !== sheet || result?.config !== config), error };
}
