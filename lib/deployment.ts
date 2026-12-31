// Public build settings only. Database credentials never belong in NEXT_PUBLIC_*.
export const cloudBuild = process.env.NEXT_PUBLIC_BIZINTEL_MODE === "cloud";
export const uploadMB = cloudBuild ? 5 : 20;
export const maxRows = cloudBuild ? 25000 : 100000;
export const maxCells = cloudBuild ? 500000 : 2000000;
