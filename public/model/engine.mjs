import { Wllama } from "./wllama.mjs";
window.bizintelEngine = async (weights, signal) => {
  const model = new Wllama(
    { "single-thread/wllama.wasm": "/model/wllama.wasm" },
    {
      suppressNativeLog: true,
      logger: { debug() {}, log() {}, error() {}, warn() {} },
    },
  );
  try {
    await model.loadModel([weights], {
      n_ctx: 4096,
      n_threads: 1,
      n_batch: 256,
    });
    signal.throwIfAborted();
  } catch (e) {
    await model.exit().catch(() => {});
    throw e;
  }
  return {
    async ask(prompt, signal, partial, progress) {
      // Qwen2.5 Instruct ChatML. Protect role delimiters in untrusted content.
      const content = prompt.replace(/<\|/g, "< |");
      const chat =
        "<|im_start|>system\nYou are Bizintel. Answer concisely using only the evidence in the question.<|im_end|>\n<|im_start|>user\n" +
        content +
        "<|im_end|>\n<|im_start|>assistant\n";
      const tokens = await model.tokenize(chat, true);
      if (tokens.length > 3800)
        throw Error("Please shorten your question or select fewer lines.");
      await model.kvClear();
      await model.samplingInit({ temp: 0.1, top_k: 20, top_p: 0.85 });
      await model.samplingAccept(tokens);
      const step = 32;
      for (let pos = 0; pos < tokens.length; pos += step) {
        signal.throwIfAborted();
        progress(
          "Reading evidence · " + Math.round((pos / tokens.length) * 100) + "%",
        );
        await model.decode(tokens.slice(pos, pos + step), {
          skipLogits: pos + step < tokens.length,
          abortSignal: signal,
        });
      }
      signal.throwIfAborted();
      progress("Writing an answer");
      const decoder = new TextDecoder();
      let result = "";
      for (let i = 0; i < 200; i++) {
        signal.throwIfAborted();
        const { piece, token } = await model.samplingSample();
        if (model.isTokenEOG(token) || token === 151645 || token === 151643)
          break;
        result += decoder.decode(piece, { stream: true });
        if (!signal.aborted) partial(result);
        await model.samplingAccept([token]);
        await model.decode([token], { abortSignal: signal });
      }
      return result + decoder.decode();
    },
    close() {
      model.exit().catch(() => {});
    },
  };
};
