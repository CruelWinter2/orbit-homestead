// A piece of a toast: plain text, coloured text, or a credit amount shown with a coin after it.
export type ToastPart = string | { text: string; color: string } | { coin: string };
