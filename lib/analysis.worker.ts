import { analyse, profile } from "./analytics";
self.onmessage = event => {
  const { sheet, config } = event.data;
  try {
    const analysis = analyse(sheet, config);
    self.postMessage({ analysis: { ...analysis, labelAt: undefined }, quality: profile(sheet) });
  } catch (e) { self.postMessage({ error: (e as Error).message }); }
};
