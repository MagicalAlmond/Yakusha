export const localFormat = format => format === "sakura" || format === "strata";

export function localServiceUrl(value) {
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && ["127.0.0.1","localhost","[::1]"].includes(url.hostname) &&
      !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}
