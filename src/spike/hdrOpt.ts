export type HdrOpt = "today" | "A" | "B" | "C";
export const hdrOpt = (localStorage.getItem("hdrOpt") ?? "today") as HdrOpt;
