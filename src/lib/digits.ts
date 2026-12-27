/** A Bangla keyboard types ০-৯. Codes need 0-9. */
export const toLatinDigits = (text: string) =>
  text.replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - 0x09e6));

export const toBanglaDigits = (value: number | string) =>
  String(value).replace(/[0-9]/g, (digit) => String.fromCharCode(0x09e6 + Number(digit)));
