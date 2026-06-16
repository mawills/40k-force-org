// Model ids display as zero-padded 4-digit numbers (0000-9999).
export const formatModelId = (id: number): string => String(id).padStart(4, "0");
