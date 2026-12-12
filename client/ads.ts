type SDK = {
  init(): Promise<void>;
  ad: {
    requestAd(
      type: "rewarded",
      callbacks: { adFinished: () => void; adError: () => void },
    ): void;
  };
};
let sdk: SDK | undefined;
export async function prepareAds() {
  if (import.meta.env.VITE_REWARDED !== "crazygames") return false;
  try {
    await new Promise<void>((ok, fail) => {
      const script = document.createElement("script");
      script.src = "https://sdk.crazygames.com/crazygames-sdk-v3.js";
      script.onload = () => ok();
      script.onerror = fail;
      document.head.append(script);
    });
    const api = (window as Window & { CrazyGames?: { SDK: SDK } }).CrazyGames
      ?.SDK;
    if (!api) return false;
    await api.init();
    sdk = api;
    return true;
  } catch {
    return false;
  }
}
export function watch() {
  return new Promise<boolean>((resolve) => {
    if (!sdk) return resolve(false);
    const timer = setTimeout(() => resolve(false), 120000);
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      resolve(ok);
    };
    try {
      sdk.ad.requestAd("rewarded", {
        adFinished: () => finish(true),
        adError: () => finish(false),
      });
    } catch {
      finish(false);
    }
  });
}
