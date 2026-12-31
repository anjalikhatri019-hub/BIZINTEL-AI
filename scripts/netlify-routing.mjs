// Only a public backend origin belongs here, never a database URI or access code.
export function backendOrigin(value, siteUrl = "") {
  let url;
  try { url = new URL(value); } catch { throw Error("Set BIZINTEL_API_ORIGIN to your Render HTTPS address before building."); }
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      url.pathname !== "/" || url.search || url.hash || !/^[a-z0-9-]+\.onrender\.com$/.test(url.hostname)) {
    throw Error("BIZINTEL_API_ORIGIN must be a Render HTTPS origin with no credentials, path, port or query.");
  }
  if (siteUrl && new URL(siteUrl).origin === url.origin) throw Error("The API origin cannot point back to this website.");
  return url.origin;
}

export function redirects(origin) {
  const target = backendOrigin(origin);
  return [
    `/api/* ${target}/api/:splat 200!`,
    `/upload/* ${target}/upload/:splat 200!`,
    `/upload ${target}/upload 200!`,
    `/health ${target}/health 200!`,
    "",
  ].join("\n");
}
