/** V4-1: stands on every agreement, nobody can take it away. Which words stood there is kept with every yes. These are the words Aangan came with; Super Admin's own: `AgreementRulesService`. */
export const AANGAN_LINE = {
  en: 'Aangan only keeps the record of this agreement. The money is between the two of you. Aangan is not responsible for any payment, loss or dispute.',
  hi: 'आंगन सिर्फ इस समझौते का रिकॉर्ड रखता है। पैसों का लेन-देन आप दोनों के बीच है। आंगन किसी भुगतान, नुकसान या झगड़े के लिए ज़िम्मेदार नहीं है।',
  gu: 'આંગન ફક્ત આ કરારનો રેકોર્ડ રાખે છે. પૈસાની લેવડ-દેવડ તમારા બંને વચ્ચે છે. આંગન કોઈ ચુકવણી, નુકસાન કે ઝઘડા માટે જવાબદાર નથી.',
} as const;
export type Lang = keyof typeof AANGAN_LINE;
export type AanganLine = Record<Lang, string>;
export const LANGS = Object.keys(AANGAN_LINE) as Lang[];
