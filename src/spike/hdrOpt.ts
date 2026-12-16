export type HdrOpt = "today" | "A" | "B" | "C";
const fromUrl = new URLSearchParams(location.search).get("hdr");
if (fromUrl) localStorage.setItem("hdrOpt", fromUrl);
export const hdrOpt = (localStorage.getItem("hdrOpt") ?? "today") as HdrOpt;
